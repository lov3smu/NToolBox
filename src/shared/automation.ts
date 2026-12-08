export const AUTOMATION_RUN_STATUSES = Object.freeze(['pending', 'running', 'success', 'error'])

export const AUTOMATION_EVENT_TYPES = Object.freeze([
  { value: 'clipboard.changed', label: '剪贴板内容变化' },
  { value: 'upload.done', label: '图床上传完成' },
  { value: 'database.query', label: '数据库查询成功' }
])

export const AUTOMATION_ACTION_TYPES = Object.freeze([
  { value: 'recipe', label: '运行 Recipe' },
  { value: 'ai', label: 'AI 处理' },
  { value: 'http', label: 'HTTP 请求' }
])

export const AUTOMATION_LIMITS = Object.freeze({
  maxRules: 50,
  nameLength: 60,
  promptLength: 4000,
  inputLength: 20000,
  resultLength: 4000,
  urlLength: 2048,
  bodyLength: 20000,
  cooldownMin: 0,
  cooldownMax: 3600,
  queueMax: 200,
  runRetention: 500
})

const EVENT_VALUES = new Set(AUTOMATION_EVENT_TYPES.map((item) => item.value))
const ACTION_VALUES = new Set(AUTOMATION_ACTION_TYPES.map((item) => item.value))

export function createAutomationRuleId() {
  return `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function normalizeCooldown(value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return 60
  return Math.min(AUTOMATION_LIMITS.cooldownMax, Math.max(AUTOMATION_LIMITS.cooldownMin, Math.round(num)))
}

function normalizeConfig(action, raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  if (action === 'recipe') {
    return { recipeId: typeof source.recipeId === 'string' ? source.recipeId.trim() : '' }
  }
  if (action === 'ai') {
    return {
      prompt: typeof source.prompt === 'string' ? source.prompt.trim().slice(0, AUTOMATION_LIMITS.promptLength) : ''
    }
  }
  return {
    method: typeof source.method === 'string' ? source.method.toUpperCase().slice(0, 16) : 'POST',
    url: typeof source.url === 'string' ? source.url.trim().slice(0, AUTOMATION_LIMITS.urlLength) : '',
    headers: typeof source.headers === 'string' ? source.headers.slice(0, AUTOMATION_LIMITS.inputLength) : '',
    body: typeof source.body === 'string' ? source.body.slice(0, AUTOMATION_LIMITS.bodyLength) : ''
  }
}

export function normalizeAutomationRule(raw = undefined) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const event = EVENT_VALUES.has(source.event) ? source.event : ''
  const action = ACTION_VALUES.has(source.action) ? source.action : ''
  return {
    id: typeof source.id === 'string' && source.id.trim() ? source.id.trim() : createAutomationRuleId(),
    name: typeof source.name === 'string' ? source.name.trim().slice(0, AUTOMATION_LIMITS.nameLength) : '',
    enabled: source.enabled !== false,
    event,
    action,
    cooldownSec: normalizeCooldown(source.cooldownSec),
    config: normalizeConfig(action, source.config),
    createdAt: Number(source.createdAt) || Date.now(),
    updatedAt: Number(source.updatedAt) || Date.now(),
    lastTriggeredAt: Number(source.lastTriggeredAt) || 0
  }
}

export function normalizeAutomationRules(raw = undefined) {
  if (!Array.isArray(raw)) return []
  const seen = new Set()
  const result: any[] = []
  for (const item of raw) {
    const rule = normalizeAutomationRule(item)
    if (!rule.name || !rule.event || !rule.action || seen.has(rule.id)) continue
    seen.add(rule.id)
    result.push(rule)
    if (result.length >= AUTOMATION_LIMITS.maxRules) break
  }
  return result
}

export function automationRuleReady(rule) {
  if (!rule || !rule.name || !rule.event || !rule.action) return false
  if (rule.action === 'recipe') return Boolean(rule.config?.recipeId)
  if (rule.action === 'ai') return Boolean(rule.config?.prompt)
  if (rule.action === 'http') return Boolean(rule.config?.url)
  return false
}

export function applyAutomationTemplate(template, payload: any = {}) {
  const text = typeof payload === 'string' ? payload : String(payload?.text ?? '')
  return String(template || '')
    .replaceAll('{{text}}', text)
    .replaceAll('{{event}}', String(payload?.event || ''))
}

export function automationEventLabel(event) {
  return AUTOMATION_EVENT_TYPES.find((item) => item.value === event)?.label || event || ''
}

export function automationActionLabel(action) {
  return AUTOMATION_ACTION_TYPES.find((item) => item.value === action)?.label || action || ''
}

export function automationPayloadText(payload) {
  if (!payload || typeof payload !== 'object') return ''
  const text = typeof payload.text === 'string' ? payload.text : ''
  return text.slice(0, AUTOMATION_LIMITS.inputLength)
}
