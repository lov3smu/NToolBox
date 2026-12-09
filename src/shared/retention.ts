export const RETENTION_DAY_OPTIONS = Object.freeze([
  { value: 0, label: '不自动清理', hint: '关闭自动清理，仅手动处理' },
  { value: 7, label: '7 天', hint: '清理 7 天前的记录' },
  { value: 30, label: '30 天', hint: '清理 30 天前的记录' },
  { value: 90, label: '90 天', hint: '清理 90 天前的记录' },
  { value: 180, label: '180 天', hint: '清理 180 天前的记录' },
  { value: 365, label: '365 天', hint: '清理一年前的记录' },
  { value: 730, label: '730 天', hint: '清理两年前的记录' }
])

export const RETENTION_DAY_VALUES = RETENTION_DAY_OPTIONS.map((option) => option.value)

export const DEFAULT_RETENTION_CONFIG = Object.freeze({
  chat_days: 0,
  activity_days: 90,
  usage_days: 180,
  clipboard_days: 0,
  agent_days: 7,
  audit_days: 180
})

export function normalizeRetentionDays(value = undefined, fallback, { allowZero = true } = {}) {
  if (value === null || value === undefined || value === '') return fallback
  const num = Number(value)
  if (!RETENTION_DAY_VALUES.includes(num)) return fallback
  if (!allowZero && num === 0) return fallback
  return num
}

export function normalizeRetentionConfig(raw = undefined) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  return {
    chat_days: normalizeRetentionDays(source.chat_days, DEFAULT_RETENTION_CONFIG.chat_days),
    activity_days: normalizeRetentionDays(source.activity_days, DEFAULT_RETENTION_CONFIG.activity_days),
    usage_days: normalizeRetentionDays(source.usage_days, DEFAULT_RETENTION_CONFIG.usage_days, { allowZero: false }),
    clipboard_days: normalizeRetentionDays(source.clipboard_days, DEFAULT_RETENTION_CONFIG.clipboard_days),
    agent_days: normalizeRetentionDays(source.agent_days, DEFAULT_RETENTION_CONFIG.agent_days),
    audit_days: normalizeRetentionDays(source.audit_days, DEFAULT_RETENTION_CONFIG.audit_days)
  }
}
