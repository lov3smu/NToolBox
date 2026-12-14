import fs from 'fs'
import path from 'path'
import { randomUUID } from 'crypto'
import { log } from '../../utils'
import { chatStream } from '../agent/chat'
import { recordActivityEvent } from '../activity'
import { notify } from '../notifications'
import { t } from '../i18n'
import { saveWorkOutput } from '../workOutputs'
import { loadUserSnippets, replaceUserSnippets } from '../sqlite/snippetRepository'
import { createRunTrace } from '../agent/runTrace'
import { createSnapshotStore } from '../agent/snapshots'
import { createToolResultStore } from '../agent/toolResults'
import { getConfig } from '../config'
import { normalizeMcpToolGrants, normalizeToolGrants } from '../../../shared/aiBehavior'
import { normalizeStagingItems, STAGING_LIMITS, upsertStagingItem } from '../../../shared/staging'
import { createScheduledTaskId, normalizeScheduledTask, SCHEDULE_LIMITS } from '../../../shared/taskSchedule'

const activeRuns = new Set()

function clipSummary(value, max = SCHEDULE_LIMITS.summaryLength) {
  const text = String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > max ? `${text.slice(0, max)}…` : text
}

function buildUserPrompt(task) {
  const parts = []
  if (task.useContext && task.lastSummary) {
    parts.push(
      `续跑说明：以下是该任务上一次运行的结果摘要，请在此基础上继续推进；如果上次已经完成，请核对后给出最终总结。\n上一次结果摘要：${task.lastSummary}`
    )
  }
  parts.push(task.prompt.trim())
  if (task.input.trim()) parts.push(`补充输入：\n${task.input.trim()}`)
  return parts.join('\n\n')
}

async function saveTaskResultToStaging(task, text) {
  if (!task.saveStaging) return null
  const content = String(text || '')
    .slice(0, STAGING_LIMITS.textLength)
    .trim()
  if (!content) return null
  const existing = normalizeStagingItems(await loadUserSnippets('staging'))
  const title = task.name || t('Agent 任务')
  let result = upsertStagingItem(existing, { title, text: content })
  if (!result.item && result.reason === 'full') {
    // 暂存区已满时移除最旧的未固定条目，让后台任务结果仍能落盘
    const items = [...existing]
    let removable = -1
    for (let index = items.length - 1; index >= 0; index -= 1) {
      if (!items[index].pinned) {
        removable = index
        break
      }
    }
    if (removable >= 0) {
      items.splice(removable, 1)
      result = upsertStagingItem(items, { title, text: content })
    }
  }
  if (!result.item) {
    log.warn(`后台 Agent 任务结果未能写入暂存区: ${task.name || task.id}`)
    return null
  }
  const saved = await replaceUserSnippets('staging', result.items)
  if (!saved || !saved.success) {
    log.warn(`后台 Agent 任务结果保存暂存区失败: ${task.name || task.id}`)
    return null
  }
  return result.item
}

async function recordAgentTaskActivity(task, { status, summary, error = '', duration, route }) {
  await recordActivityEvent({
    kind: 'ai_run',
    title: task.name || t('Agent 任务'),
    body: clipSummary(error || summary, 500),
    route: route || '/scheduled-tasks',
    refId: task.id,
    status,
    duration,
    ts: Date.now()
  })
}

// 运行产物独立于暂存架：即使任务不保存到暂存区，也能在重启后检索并回源。
async function saveAgentTaskOutput(task, { runId, status, content, summary, files }) {
  try {
    await saveWorkOutput({
      source: 'agent-task',
      sourceId: task.id,
      runId,
      status,
      title: task.name || t('Agent 任务'),
      content: String(content || summary || ''),
      files: Array.isArray(files) ? files : [],
      workspace: task.workspace || ''
    })
  } catch (error) {
    log.warn(`后台 Agent 任务产物写入失败: ${task.name || task.id}:`, error?.message)
  }
}

function ensureWorkspace(workspace) {
  if (!workspace) return ''
  if (!path.isAbsolute(workspace)) {
    throw new (globalThis as any).Error(t('工作目录必须是绝对路径'))
  }
  let stat: fs.Stats
  try {
    stat = fs.statSync(workspace)
  } catch {
    throw new (globalThis as any).Error(t('工作目录不存在'))
  }
  if (!stat.isDirectory()) throw new (globalThis as any).Error(t('工作目录不存在'))
  return workspace
}

function createBackgroundRunContext(task, runId, options: any = {}) {
  const trace = createRunTrace(runId, {
    provider: options.provider || '',
    model: options.model || '',
    workspacePath: task.workspace || '',
    conversationId: `agent-task:${task.id}`,
    approvalPolicy: task.approvalPolicy,
    toolsEnabled: true
  })
  const snapshots = createSnapshotStore(runId, {
    conversationId: `agent-task:${task.id}`,
    workspacePath: task.workspace || ''
  })
  const toolResults = createToolResultStore(runId)
  let isToolAllowed
  try {
    const agentConfig = getConfig().ai?.agent || {}
    const persistentToolGrants = new Set(normalizeToolGrants(agentConfig.tool_grants))
    const persistentMcpGrants = new Set(normalizeMcpToolGrants(agentConfig.mcp_tool_grants))
    isToolAllowed = (key) => persistentToolGrants.has(key) || persistentMcpGrants.has(key)
  } catch (error) {
    log.warn('读取后台任务持久授权失败:', error?.message)
  }
  return { trace, snapshots, toolResults, isToolAllowed }
}

async function runAgentAttempt(task, usageSource = 'automation', runContext: any = {}) {
  const workspace = ensureWorkspace(task.workspace)
  const previousSummary = task.useContext ? task.lastSummary : ''
  const result: any = await chatStream(
    [{ role: 'user', content: buildUserPrompt(task) }],
    {
      workspacePath: workspace || undefined,
      contextSummary: previousSummary ? `上次运行摘要：${previousSummary}` : '',
      taskContext: {
        goal: task.name || task.prompt.trim().slice(0, SCHEDULE_LIMITS.nameLength),
        status: 'running',
        history: previousSummary ? [{ goal: previousSummary, status: 'completed', updatedAt: 0 }] : []
      },
      approvalPolicy: task.approvalPolicy,
      maxIterations: task.maxIterations,
      agentTimeout: task.timeoutMinutes * 60 * 1000,
      toolsEnabled: true,
      usageSource,
      snapshots: runContext.snapshots,
      toolResults: runContext.toolResults,
      trace: runContext.trace,
      isToolAllowed: runContext.isToolAllowed
    },
    undefined
  )

  const content = String(result?.content || '').trim()
  const summary = clipSummary(result?.summary || content || '')
  const denied = Math.max(0, Math.floor(Number(result?.denied) || 0))
  const termination =
    result?.termination || (result?.cancelled ? 'cancelled' : result?.success ? 'goal_reached' : 'error')
  const cancelled = result?.cancelled === true || termination === 'cancelled'
  const failed = !result?.success || cancelled || denied > 0 || (termination && termination !== 'goal_reached')
  if (failed) {
    let message = result?.error
    let category = result?.category || ''
    if (!message) {
      if (cancelled) {
        message = t('任务已取消')
        category = category || 'cancelled'
      } else if (denied > 0) {
        message = t('后台任务没有交互审批通道，{p0} 次需要授权的操作已被拒绝', { p0: denied })
        category = 'approval'
      } else if (termination === 'max_steps') {
        message = t('已达到最大执行轮次，任务未完成')
        category = 'max_steps'
      } else if (termination === 'timeout') {
        message = t('Agent 任务执行超时')
        category = 'timeout'
      } else {
        message = t('Agent 任务执行失败')
      }
    } else if (denied > 0 && !cancelled) {
      // 后台任务缺少交互审批通道，优先给出明确的审批失败原因
      message = t('后台任务没有交互审批通道，{p0} 次需要授权的操作已被拒绝', { p0: denied })
      category = 'approval'
    }
    const error: any = new (globalThis as any).Error(message)
    error.summary = summary
    error.content = content
    error.category = category
    error.termination = termination
    error.cancelled = cancelled
    error.denied = denied
    error.fileChanges = Array.isArray(result?.fileChanges) ? result.fileChanges : []
    error.usage = result?.usage || null
    throw error
  }
  return {
    content: content || summary,
    summary: summary || clipSummary(content, SCHEDULE_LIMITS.summaryLength),
    fileChanges: Array.isArray(result?.fileChanges) ? result.fileChanges : [],
    termination,
    usage: result?.usage || null
  }
}

export async function executeAgentTask(task, options: any = {}) {
  const normalized = normalizeScheduledTask(task)
  if (!normalized.id) normalized.id = createScheduledTaskId()
  if (!normalized.prompt.trim()) {
    throw new (globalThis as any).Error(t('请填写 Agent 任务提示词'))
  }
  if (activeRuns.has(normalized.id)) {
    throw new (globalThis as any).Error(t('任务正在执行中'))
  }
  activeRuns.add(normalized.id)
  const startedAt = Date.now()
  const runId = randomUUID()
  try {
    const runContext = createBackgroundRunContext(normalized, runId, options)
    let lastError: any = null
    for (let attempt = 0; attempt <= normalized.retries; attempt += 1) {
      try {
        const outcome = await runAgentAttempt(normalized, options.usageSource || 'automation', runContext)
        await saveTaskResultToStaging(normalized, outcome.content)
        await saveAgentTaskOutput(normalized, {
          runId,
          status: 'completed',
          content: outcome.content,
          summary: outcome.summary,
          files: outcome.fileChanges
        })
        await recordAgentTaskActivity(normalized, {
          status: 'success',
          summary: outcome.summary,
          duration: Date.now() - startedAt,
          route: options.route
        })
        await runContext.trace.finish({
          status: outcome.termination || 'goal_reached',
          termination: outcome.termination || 'goal_reached',
          summary: outcome.summary,
          usage: outcome.usage,
          content: outcome.content
        })
        return outcome.summary
      } catch (error) {
        lastError = error
        log.warn(
          `后台 Agent 任务执行失败（${attempt + 1}/${normalized.retries + 1}）: ${normalized.name || normalized.id}:`,
          error?.message
        )
        // 每次重试都更新续跑上下文，避免沿用上一次尝试前的旧摘要
        normalized.lastSummary = clipSummary(error?.summary || error?.message || '')
        normalized.lastError = clipSummary(error?.message || '')
        if (
          error?.category === 'config' ||
          error?.category === 'approval' ||
          error?.category === 'cancelled' ||
          error?.cancelled
        ) {
          break
        }
      }
    }
    if (lastError?.content && normalized.saveStaging) {
      await saveTaskResultToStaging(normalized, lastError.content).catch(() => {})
    }
    await saveAgentTaskOutput(normalized, {
      runId,
      status: lastError?.cancelled ? 'cancelled' : 'failed',
      content: lastError?.content,
      summary: lastError?.summary,
      files: lastError?.fileChanges
    })
    await recordAgentTaskActivity(normalized, {
      status: 'failed',
      summary: lastError?.summary || '',
      error: lastError?.message || t('Agent 任务执行失败'),
      duration: Date.now() - startedAt,
      route: options.route
    })
    await runContext.trace.finish({
      status: lastError?.cancelled ? 'cancelled' : lastError?.termination || 'error',
      termination: lastError?.termination || (lastError?.cancelled ? 'cancelled' : 'error'),
      summary: lastError?.summary || null,
      usage: lastError?.usage || null,
      error: lastError?.message || t('Agent 任务执行失败'),
      content: lastError?.content || ''
    })
    const failure: any = new (globalThis as any).Error(lastError?.message || t('Agent 任务执行失败'))
    if (lastError?.summary) failure.summary = lastError.summary
    if (lastError?.category) failure.category = lastError.category
    if (lastError?.termination) failure.termination = lastError.termination
    if (lastError?.cancelled) failure.cancelled = true
    throw failure
  } finally {
    activeRuns.delete(normalized.id)
  }
}

export async function startAgentTaskNow(payload) {
  const source = payload && typeof payload === 'object' ? payload : {}
  const rawGoal = typeof source.goal === 'string' ? source.goal : typeof source.prompt === 'string' ? source.prompt : ''
  const goal = rawGoal.trim().slice(0, SCHEDULE_LIMITS.promptLength)
  if (!goal) return { success: false, error: t('请填写任务目标') }
  const workspace = typeof source.workspace === 'string' ? source.workspace.trim() : ''
  if (workspace) {
    try {
      ensureWorkspace(workspace)
    } catch (error) {
      return { success: false, error: error?.message || t('工作目录不存在') }
    }
  }
  const name = (typeof source.name === 'string' && source.name.trim() ? source.name.trim() : goal.split('\n')[0]).slice(
    0,
    SCHEDULE_LIMITS.nameLength
  )
  const task = normalizeScheduledTask({
    id: createScheduledTaskId(),
    name,
    action: 'agent',
    prompt: goal,
    input: typeof source.input === 'string' ? source.input : '',
    workspace,
    approvalPolicy: source.approvalPolicy,
    maxIterations: source.maxIterations,
    timeoutMinutes: source.timeoutMinutes,
    retries: source.retries,
    useContext: source.useContext,
    saveStaging: source.saveStaging,
    createdAt: Date.now()
  })
  void executeAgentTask(task, { route: source.route || '/chat' })
    .then((summary) => {
      void notify('agent_done', {
        title: t('后台 Agent 任务完成'),
        body: t('{name}：{summary}', { name: task.name, summary: summary || t('已完成') }),
        level: 'success',
        target: '/staging'
      })
    })
    .catch((error) => {
      void notify('agent_done', {
        title: t('后台 Agent 任务失败'),
        body: t('{name}：{error}', { name: task.name, error: error?.message || t('执行失败') }),
        level: 'error',
        target: '/staging'
      })
    })
  return {
    success: true,
    task,
    message: t('已开始在后台运行，结果将写入暂存区与活动时间线')
  }
}
