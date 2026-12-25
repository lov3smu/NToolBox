import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { getConfig } from '../config'
import { t } from '../i18n'
import { log } from '../../utils'
import { runRecipeWithAi } from '../ai/recipeRunner'
import { runOneShotAi } from '../ai/inline'
import { sendHttpRequest } from '../network'
import { resolveRequestSecrets } from '../profiles'
import { parseHeaderLines } from '../../../shared/httpClient'
import { normalizeRecipeSteps, RECIPE_ERROR_LABELS } from '../../../shared/recipes'
import { normalizeMcpToolGrants, normalizeToolGrants } from '../../../shared/aiBehavior'
import { chatStream } from '../agent/chat'
import { createRunTrace } from '../agent/runTrace'
import { createSnapshotStore } from '../agent/snapshots'
import { createToolResultStore } from '../agent/toolResults'
import {
  createWorkflowId,
  createWorkflowRunId,
  evaluateWorkflowCondition,
  normalizeWorkflow,
  normalizeWorkflowRunInput,
  renderWorkflowTemplate,
  validateWorkflow,
  WORKFLOW_LIMITS
} from '../../../shared/workflow'
import {
  clearWorkflowRuns as clearWorkflowRunRecords,
  countWorkflowRecords,
  deleteWorkflowRecord,
  getWorkflowRecord,
  getWorkflowRunRecord,
  insertWorkflowRun,
  listWorkflowRecords,
  listWorkflowRuns as listWorkflowRunRecords,
  pruneWorkflowRuns,
  saveWorkflowRecord,
  updateWorkflowRun
} from '../sqlite/workflowRepository'
import { runWorkflowDag } from './engine'

const activeRuns = new Map<string, { cancelled: boolean }>()

function ensureWorkspace(workspace) {
  const value = typeof workspace === 'string' ? workspace.trim() : ''
  if (!value) return ''
  if (!path.isAbsolute(value)) throw new Error(t('工作目录必须是绝对路径'))
  let stat: fs.Stats
  try {
    stat = fs.statSync(value)
  } catch {
    throw new Error(t('工作目录不存在'))
  }
  if (!stat.isDirectory()) throw new Error(t('工作目录不存在'))
  return value
}

function findRecipe(recipeId) {
  const list = getConfig()?.recipes
  if (!Array.isArray(list)) return null
  return list.find((item) => item && item.id === recipeId) || null
}

function buildTemplateVariables(payload: any) {
  const outputs: Record<string, string> = {}
  for (const [id, entry] of Object.entries(payload.results || {}) as [string, any][]) {
    if (entry && entry.status === 'success') outputs[id] = entry.output
  }
  return {
    input: payload.input,
    workflowInput: payload.workflowInput,
    prev: payload.input,
    nodes: outputs,
    results: payload.results || {}
  }
}

function createWorkflowRunContext(runId, workspace) {
  const trace = createRunTrace(`${runId}-${randomUUID().slice(0, 8)}`, {
    workspacePath: workspace,
    conversationId: `workflow:${runId}`,
    toolsEnabled: true
  })
  const snapshots = createSnapshotStore(runId, {
    conversationId: `workflow:${runId}`,
    workspacePath: workspace
  })
  const toolResults = createToolResultStore(runId)
  let isToolAllowed
  try {
    const agentConfig = getConfig().ai?.agent || {}
    const toolGrants = new Set(normalizeToolGrants(agentConfig.tool_grants))
    const mcpGrants = new Set(normalizeMcpToolGrants(agentConfig.mcp_tool_grants))
    isToolAllowed = (key) => toolGrants.has(key) || mcpGrants.has(key)
  } catch (error) {
    log.warn('读取工作流持久授权失败:', error?.message)
  }
  return { trace, snapshots, toolResults, isToolAllowed }
}

async function runRecipeNode(node, payload) {
  const steps = node.config.recipeId
    ? normalizeRecipeSteps(
        (() => {
          const recipe = findRecipe(node.config.recipeId)
          if (!recipe) throw new Error(t('工作流引用的 Recipe 不存在'))
          return recipe.steps
        })()
      )
    : normalizeRecipeSteps(node.config.steps)
  if (!steps.length) throw new Error(t('工作流引用的 Recipe 没有可用步骤'))
  const result: any = await runRecipeWithAi(steps, payload.input, {
    source: 'workflow',
    shouldStop: payload.shouldStop
  })
  if (!result.ok) {
    const label = t(RECIPE_ERROR_LABELS[result.error] || '执行失败')
    throw new Error(result.errorText ? `${label}：${result.errorText}` : label)
  }
  return { output: result.value }
}

async function runAiNode(node, payload) {
  const variables = buildTemplateVariables(payload)
  const prompt = renderWorkflowTemplate(node.config.prompt, variables)
  const userInput = payload.input.trim() || t('请执行以上任务。')
  const result: any = await runOneShotAi({
    messages: [
      { role: 'system', content: prompt },
      { role: 'user', content: userInput }
    ],
    maxTokens: 4096,
    temperature: 0.3,
    shouldStop: payload.shouldStop,
    source: 'workflow'
  })
  if (!result.success) throw new Error(result.error || t('AI 请求失败'))
  return { output: result.content, metadata: { model: result.model || '' } }
}

async function runHttpNode(node, payload) {
  const variables = buildTemplateVariables(payload)
  const url = renderWorkflowTemplate(node.config.url, variables)
  let parsed
  try {
    parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('invalid')
  } catch {
    throw new Error(t('请输入有效的 http(s) 请求地址'))
  }
  const headersText = renderWorkflowTemplate(node.config.headersText || '', variables)
  const headers = parseHeaderLines(headersText)
  if (!headers.ok) throw new Error(t('请求头格式无效，应为「名称: 值」'))
  const body =
    node.config.method === 'GET' || node.config.method === 'HEAD'
      ? ''
      : renderWorkflowTemplate(node.config.body || '', variables)
  const resolved = await resolveRequestSecrets({ url, headers: headers.headers, body })
  if (!resolved.ok) throw new Error(resolved.error)
  const response: any = await sendHttpRequest({
    method: node.config.method,
    url: resolved.request.url,
    headers: resolved.request.headers,
    body: resolved.request.body
  })
  if (!response.success) throw new Error(response.error || t('请求失败'))
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}`)
  }
  return {
    output: response.body || `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}`,
    metadata: { status: response.status, elapsedMs: response.elapsedMs, truncated: response.truncated }
  }
}

async function runAgentNode(node, payload, runId, options) {
  const variables = buildTemplateVariables(payload)
  const prompt = renderWorkflowTemplate(node.config.prompt, variables)
  const workspace = ensureWorkspace(options.workspace)
  const contentParts = [prompt]
  if (payload.input.trim()) contentParts.push(`补充输入：\n${payload.input.trim()}`)
  const context = createWorkflowRunContext(`${runId}-${node.id}`, workspace)
  let result: any
  try {
    result = await chatStream(
      [{ role: 'user', content: contentParts.join('\n\n') }],
      {
        workspacePath: workspace || undefined,
        approvalPolicy: node.config.approvalPolicy,
        maxIterations: node.config.maxIterations,
        agentTimeout: node.timeoutSec * 1000,
        toolsEnabled: true,
        usageSource: 'workflow',
        shouldStop: payload.shouldStop,
        snapshots: context.snapshots,
        toolResults: context.toolResults,
        trace: context.trace,
        isToolAllowed: context.isToolAllowed
      },
      undefined
    )
  } catch (error) {
    await context.trace.finish({ status: 'error', error: error?.message || String(error) }).catch(() => {})
    throw error
  }
  const denied = Math.max(0, Math.floor(Number(result?.denied) || 0))
  const content = String(result?.content || '').trim()
  if (!result?.success) {
    const message =
      result?.error || (denied > 0 ? t('工作流 Agent 节点没有交互审批通道，写操作已被拒绝') : t('Agent 节点执行失败'))
    await context.trace
      .finish({ status: 'error', error: message, content, usage: result?.usage || null })
      .catch(() => {})
    throw new Error(message)
  }
  await context.trace
    .finish({
      status: 'goal_reached',
      termination: result?.termination || 'goal_reached',
      summary: content.slice(0, 400),
      usage: result?.usage || null,
      content
    })
    .catch(() => {})
  return {
    output: content,
    metadata: {
      denied,
      usage: result?.usage || null,
      termination: result?.termination || ''
    }
  }
}

async function runNode(payload) {
  const { node } = payload
  if (node.type === 'recipe') return await runRecipeNode(node, payload)
  if (node.type === 'ai') return await runAiNode(node, payload)
  if (node.type === 'http') return await runHttpNode(node, payload)
  if (node.type === 'condition') {
    const matched = evaluateWorkflowCondition(node.config.operator, payload.input, node.config.value)
    return { output: matched ? 'true' : 'false', metadata: { matched } }
  }
  if (node.type === 'agent') return await runAgentNode(node, payload, payload.runId, payload.options || {})
  throw new Error(t('不支持的节点类型'))
}

async function pruneRuns() {
  try {
    await pruneWorkflowRuns({ keep: WORKFLOW_LIMITS.runRetention })
  } catch (error) {
    log.warn('裁剪工作流运行记录失败:', error?.message)
  }
}

export async function getWorkflowState() {
  const [workflows, runs] = await Promise.all([
    listWorkflowRecords(),
    listWorkflowRunRecords({ limit: WORKFLOW_LIMITS.runListLimit })
  ])
  return { success: true, workflows, runs }
}

export async function saveWorkflow(raw) {
  const normalized = normalizeWorkflow(raw)
  const validation = validateWorkflow(normalized)
  if (!validation.ok) return { success: false, error: t(validation.error) }
  const existing = await getWorkflowRecord(normalized.id)
  if (!existing) {
    const count = await countWorkflowRecords()
    if (count >= WORKFLOW_LIMITS.maxWorkflows) {
      return { success: false, error: t('工作流数量已达上限（{p0} 个）', { p0: WORKFLOW_LIMITS.maxWorkflows }) }
    }
  }
  const saved = await saveWorkflowRecord(normalized)
  return { success: true, workflow: saved }
}

export async function deleteWorkflow(id) {
  const removed = await deleteWorkflowRecord(id)
  if (!removed) return { success: false, error: t('工作流不存在') }
  return { success: true }
}

export async function listWorkflowRuns(options: any = {}) {
  return await listWorkflowRunRecords({
    workflowId: options.workflowId,
    limit: options.limit || WORKFLOW_LIMITS.runListLimit
  })
}

export async function getWorkflowRun(id) {
  const run = await getWorkflowRunRecord(id)
  if (!run) return { success: false, error: t('运行记录不存在') }
  return { success: true, run }
}

export async function clearWorkflowRuns(options: any = {}) {
  const removed = await clearWorkflowRunRecords(options || {})
  return { success: true, removed }
}

export function cancelWorkflowRun(runId) {
  const entry = activeRuns.get(String(runId || ''))
  if (!entry) return { success: false, error: t('运行已结束或不存在') }
  entry.cancelled = true
  return { success: true }
}

export async function runWorkflow(payload: any = {}) {
  const id = typeof payload.id === 'string' ? payload.id.trim() : ''
  const workflow = id ? await getWorkflowRecord(id) : null
  if (!workflow) return { success: false, error: t('工作流不存在') }
  const validation = validateWorkflow(workflow)
  if (!validation.ok) return { success: false, error: t(validation.error) }
  if (!workflow.enabled) return { success: false, error: t('工作流已停用，启用后才能运行。') }
  let workspace = ''
  try {
    workspace = ensureWorkspace(payload.workspace)
  } catch (error) {
    return { success: false, error: error?.message || t('工作目录不存在') }
  }
  const input = normalizeWorkflowRunInput(payload)
  const runId = createWorkflowRunId()
  const startedAt = Date.now()
  const state = { cancelled: false }
  activeRuns.set(runId, state)
  const runRecord = await insertWorkflowRun({
    id: runId,
    workflowId: workflow.id,
    workflowName: workflow.name,
    status: 'running',
    input,
    workflow: { ...workflow, nodes: workflow.nodes },
    results: {},
    startedAt
  })
  const shouldStop = () => state.cancelled
  let lastPersist = 0
  const persist = (results, force = false) => {
    const now = Date.now()
    if (!force && now - lastPersist < 250) return
    lastPersist = now
    void updateWorkflowRun(runId, { results }).catch((error) => {
      log.warn('更新工作流运行结果失败:', error?.message)
    })
  }
  try {
    const outcome = await runWorkflowDag({
      workflow,
      input,
      shouldStop,
      concurrency: WORKFLOW_LIMITS.maxConcurrency,
      onResults: (results) => persist(results),
      runNode: (nodePayload) =>
        runNode({
          ...nodePayload,
          runId,
          options: { workspace }
        })
    })
    const endedAt = Date.now()
    const updated = await updateWorkflowRun(runId, {
      status: outcome.status,
      results: outcome.results,
      error: outcome.error || '',
      durationMs: endedAt - startedAt,
      endedAt
    })
    await pruneRuns()
    return {
      success: outcome.status === 'success',
      run: updated || { ...runRecord, status: outcome.status, results: outcome.results, error: outcome.error || '' },
      ...(outcome.status === 'success' ? {} : { error: outcome.error || t('工作流执行未成功') })
    }
  } catch (error) {
    const endedAt = Date.now()
    const message = error?.message || String(error)
    const updated = await updateWorkflowRun(runId, {
      status: 'error',
      error: message,
      durationMs: endedAt - startedAt,
      endedAt
    })
    return { success: false, run: updated, error: message }
  } finally {
    activeRuns.delete(runId)
  }
}

export async function createWorkflowDraft(raw: any = {}) {
  return normalizeWorkflow({
    ...raw,
    id: raw?.id || createWorkflowId()
  })
}
