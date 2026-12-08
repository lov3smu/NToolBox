// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import fs from 'fs'
import path from 'path'
import { randomUUID } from 'crypto'
import { log } from '../../utils'
import { getDataDir } from '../../utils/path'
import { writeFileAtomic } from '../../utils/atomicFile'
import { getConfig } from '../config'
import { t } from '../i18n'
import { runRecipeWithAi } from '../ai/recipeRunner'
import { runOneShotAi } from '../ai/inline'
import { parseHeaderLines } from '../../../shared/httpClient'
import { sendHttpRequest } from '../httpClient'
import { resolveRequestSecrets } from '../profiles'
import {
  AUTOMATION_LIMITS,
  applyAutomationTemplate,
  automationPayloadText,
  automationRuleReady,
  createAutomationRuleId,
  normalizeAutomationRule,
  normalizeAutomationRules
} from '../../../shared/automation'
import { normalizeRecipeSteps, RECIPE_ERROR_LABELS } from '../../../shared/recipes'
import {
  claimNextAutomationRun,
  clearAutomationRuns,
  countPendingAutomationRuns,
  finishAutomationRun,
  insertAutomationRun,
  listAutomationRuns,
  pruneAutomationRuns
} from '../sqlite/automationRepository'

const FILE_NAME = 'automation-rules.json'

let rules = null
let loading = null
let processing = false
let persistTimer = null

function rulesPath() {
  return path.join(getDataDir(), FILE_NAME)
}

async function loadRules() {
  if (rules) return rules
  if (!loading) {
    loading = (async () => {
      try {
        const raw = JSON.parse(await fs.promises.readFile(rulesPath(), 'utf8'))
        rules = normalizeAutomationRules(raw?.rules)
      } catch {
        rules = []
      }
      return rules
    })()
  }
  return loading
}

function persistSoon() {
  if (persistTimer) return
  persistTimer = setTimeout(() => {
    persistTimer = null
    void persistRules()
  }, 300)
  persistTimer.unref?.()
}

async function persistRules() {
  try {
    await fs.promises.mkdir(getDataDir(), { recursive: true })
    await writeFileAtomic(rulesPath(), JSON.stringify({ rules }, null, 2), 'utf8')
  } catch (error) {
    log.warn('保存自动化规则失败:', error.message)
  }
}

function sanitizePayload(payload) {
  const source = payload && typeof payload === 'object' ? payload : {}
  const result: any = {}
  if (typeof source.text === 'string') result.text = source.text.slice(0, AUTOMATION_LIMITS.inputLength)
  for (const key of ['kind', 'url', 'name', 'provider', 'sql', 'connection', 'database']) {
    if (typeof source[key] === 'string') result[key] = source[key].slice(0, AUTOMATION_LIMITS.inputLength)
  }
  for (const key of ['rowCount', 'size']) {
    if (Number.isFinite(Number(source[key]))) result[key] = Number(source[key])
  }
  return result
}

function findRecipe(recipeId) {
  const list = getConfig()?.recipes
  if (!Array.isArray(list)) return null
  return list.find((item) => item && item.id === recipeId) || null
}

async function executeRecipeAction(rule, input) {
  const recipe = findRecipe(rule.config.recipeId)
  if (!recipe) throw new Error(t('自动化引用的 Recipe 不存在'))
  const steps = normalizeRecipeSteps(recipe.steps)
  if (!steps.length) throw new Error(t('自动化引用的 Recipe 没有可用步骤'))
  const result = await runRecipeWithAi(steps, input, { source: 'automation' })
  if (!result.ok) {
    const label = t(RECIPE_ERROR_LABELS[result.error] || '执行失败')
    throw new Error(result.errorText ? `${label}：${result.errorText}` : label)
  }
  return result.value
}

async function executeAiAction(rule, input) {
  const prompt = rule.config.prompt
  const content = input.trim() ? input : t('（事件未包含文本）')
  const result = await runOneShotAi({
    messages: [
      { role: 'system', content: prompt },
      { role: 'user', content }
    ],
    maxTokens: 4096,
    temperature: 0.3,
    source: 'automation'
  })
  if (!result.success) throw new Error(result.error || t('AI 请求失败'))
  return result.content
}

async function executeHttpAction(rule, input, payload) {
  const url = applyAutomationTemplate(rule.config.url, { text: input, event: payload.event })
  const body = applyAutomationTemplate(rule.config.body, { text: input, event: payload.event })
  let parsed
  try {
    parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('invalid')
  } catch {
    throw new Error(t('请输入有效的 http(s) 请求地址'))
  }
  const headers = parseHeaderLines(rule.config.headers)
  if (!headers.ok) throw new Error(t('请求头格式无效，应为「名称: 值」'))
  const resolved = await resolveRequestSecrets({ url, headers: headers.headers, body })
  if (!resolved.ok) throw new Error(resolved.error)
  const response = await sendHttpRequest({
    method: rule.config.method,
    url: resolved.request.url,
    headers: resolved.request.headers,
    body: resolved.request.body
  })
  if (!response.success) throw new Error(response.error || t('请求失败'))
  return `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''} · ${response.size} B · ${
    response.elapsedMs
  } ms`
}

async function executeAutomationRun(run) {
  const startedAt = Date.now()
  try {
    const rule = normalizeAutomationRule(run.rule)
    const payload = run.payload && typeof run.payload === 'object' ? run.payload : {}
    const input = run.input || automationPayloadText(payload)
    let result = ''
    if (rule.action === 'recipe') result = await executeRecipeAction(rule, input)
    else if (rule.action === 'ai') result = await executeAiAction(rule, input)
    else if (rule.action === 'http') result = await executeHttpAction(rule, input, payload)
    else throw new Error(t('不支持的自动化动作'))
    const text = String(result || '').slice(0, AUTOMATION_LIMITS.resultLength)
    await finishAutomationRun(run.id, { status: 'success', result: text, durationMs: Date.now() - startedAt })
    log.info(`自动化规则执行成功: ${run.ruleName || run.ruleId}`)
    return { success: true, result: text }
  } catch (error) {
    const message = error?.message || t('执行失败')
    await finishAutomationRun(run.id, { status: 'error', error: message, durationMs: Date.now() - startedAt })
    log.warn(`自动化规则执行失败: ${run.ruleName || run.ruleId}:`, message)
    return { success: false, error: message }
  }
}

async function processQueue() {
  if (processing) return
  processing = true
  try {
    for (;;) {
      const run = await claimNextAutomationRun()
      if (!run) break
      await executeAutomationRun(run)
    }
  } catch (error) {
    log.warn('处理自动化队列失败:', error.message)
  } finally {
    processing = false
  }
}

export async function emitAutomationEvent(event, payload: any = {}) {
  try {
    const list = await loadRules()
    const matching = list.filter((rule) => rule.enabled && rule.event === event && automationRuleReady(rule))
    if (!matching.length) return 0
    const queued = await countPendingAutomationRuns()
    if (queued >= AUTOMATION_LIMITS.queueMax) {
      log.warn(`自动化队列已满（${queued}），跳过事件 ${event}`)
      return 0
    }
    const now = Date.now()
    const input = automationPayloadText(payload)
    let created = 0
    for (const rule of matching) {
      if (rule.cooldownSec > 0 && now - rule.lastTriggeredAt < rule.cooldownSec * 1000) continue
      if (queued + created >= AUTOMATION_LIMITS.queueMax) break
      rule.lastTriggeredAt = now
      rule.updatedAt = now
      await insertAutomationRun({
        id: randomUUID(),
        ruleId: rule.id,
        ruleName: rule.name,
        event,
        action: rule.action,
        input,
        payload: { ...sanitizePayload(payload), event },
        rule,
        createdAt: now
      })
      created += 1
    }
    if (created) {
      persistSoon()
      void processQueue()
    }
    return created
  } catch (error) {
    log.warn('触发自动化事件失败:', error.message)
    return 0
  }
}

export async function getAutomationState() {
  const list = await loadRules()
  await pruneAutomationRuns({ keep: AUTOMATION_LIMITS.runRetention }).catch(() => 0)
  return { success: true, rules: list, runs: await listAutomationRuns({ limit: 50 }) }
}

export async function saveAutomationRule(raw) {
  const list = await loadRules()
  const source = raw && typeof raw === 'object' ? raw : {}
  const current = source.id ? list.find((rule) => rule.id === source.id) : null
  const rule = normalizeAutomationRule({
    ...source,
    id: current?.id || createAutomationRuleId(),
    createdAt: current?.createdAt || Date.now(),
    lastTriggeredAt: current?.lastTriggeredAt || 0,
    updatedAt: Date.now()
  })

  if (!rule.name) return { success: false, error: t('请输入规则名称') }
  if (!rule.event) return { success: false, error: t('请选择触发事件') }
  if (!rule.action) return { success: false, error: t('请选择执行动作') }
  if (rule.action === 'recipe') {
    const recipe = findRecipe(rule.config.recipeId)
    if (!recipe) return { success: false, error: t('请选择要运行的 Recipe') }
    if (!normalizeRecipeSteps(recipe.steps).length) {
      return { success: false, error: t('所选 Recipe 没有可用步骤') }
    }
  }
  if (rule.action === 'ai' && !rule.config.prompt) {
    return { success: false, error: t('请填写 AI 提示词') }
  }
  if (rule.action === 'http') {
    if (!rule.config.url) return { success: false, error: t('请填写请求地址') }
    try {
      const parsed = new URL(rule.config.url.replaceAll('{{text}}', 'x').replaceAll('{{event}}', 'x'))
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('invalid')
    } catch {
      return { success: false, error: t('请输入有效的 http(s) 请求地址') }
    }
  }
  if (!current && list.length >= AUTOMATION_LIMITS.maxRules) {
    return { success: false, error: t('最多创建 {p0} 条自动化规则', { p0: AUTOMATION_LIMITS.maxRules }) }
  }

  rules = current ? list.map((item) => (item.id === rule.id ? rule : item)) : [...list, rule]
  await persistRules()
  return { success: true, rule, rules }
}

export async function deleteAutomationRule(id) {
  const list = await loadRules()
  rules = list.filter((rule) => rule.id !== id)
  await persistRules()
  return { success: true, rules }
}

export async function clearAutomationRunHistory() {
  const removed = await clearAutomationRuns()
  return { success: true, removed, runs: await listAutomationRuns({ limit: 50 }) }
}

export function startAutomationEngine() {
  void pruneAutomationRuns({ keep: AUTOMATION_LIMITS.runRetention }).catch(() => 0)
  void processQueue()
  log.info('自动化引擎已启动')
}
