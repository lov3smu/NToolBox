// Work 只读聚合模型：把 Chat 任务、计划任务与自动化运行统一为可展示的任务摘要。
// M2 只做投影，不替代任何来源的持久化与执行。
export const WORK_SOURCES = Object.freeze(['chat', 'scheduled', 'automation'])
export const WORK_STATUSES = Object.freeze([
  'draft',
  'ready',
  'running',
  'completed',
  'failed',
  'cancelled',
  'disabled'
])
export const WORK_TRIGGERS = Object.freeze(['manual', 'schedule', 'event'])

export const WORK_LIMITS = Object.freeze({
  limitDefault: 30,
  limitMax: 100,
  titleLength: 160,
  workspaceLength: 500
})

const STATUS_ALIASES = Object.freeze({
  draft: 'draft',
  ready: 'ready',
  pending: 'ready',
  running: 'running',
  completed: 'completed',
  success: 'completed',
  failed: 'failed',
  error: 'failed',
  cancelled: 'cancelled',
  canceled: 'cancelled',
  disabled: 'disabled'
})

export type WorkSource = 'chat' | 'scheduled' | 'automation'
export type WorkStatus = 'draft' | 'ready' | 'running' | 'completed' | 'failed' | 'cancelled' | 'disabled'
export type WorkTrigger = 'manual' | 'schedule' | 'event'

export type WorkSummary = {
  id: string
  source: WorkSource
  sourceId: string
  title: string
  status: WorkStatus
  trigger: WorkTrigger
  workspace: string
  enabled: boolean
  createdAt: number
  updatedAt: number
}

export function isWorkSource(value): value is WorkSource {
  return WORK_SOURCES.includes(value)
}

export function normalizeWorkSource(value): WorkSource {
  return isWorkSource(value) ? value : 'chat'
}

export function normalizeWorkStatus(value): WorkStatus {
  return STATUS_ALIASES[String(value || '').toLowerCase()] || 'draft'
}

export function normalizeWorkTrigger(value): WorkTrigger {
  return WORK_TRIGGERS.includes(value) ? value : 'manual'
}

export function normalizeWorkSummary(raw): WorkSummary | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const source = String(raw.source || '')
  if (!isWorkSource(source)) return null
  const sourceId = String(raw.sourceId || '').trim()
  if (!sourceId) return null
  return {
    id: raw.id ? String(raw.id) : `${source}:${sourceId}`,
    source,
    sourceId,
    title: (String(raw.title || '').trim() || '未命名任务').slice(0, WORK_LIMITS.titleLength),
    status: normalizeWorkStatus(raw.status),
    trigger: normalizeWorkTrigger(raw.trigger),
    workspace: String(raw.workspace || '')
      .trim()
      .slice(0, WORK_LIMITS.workspaceLength),
    enabled: raw.enabled !== false,
    createdAt: Number(raw.createdAt) || 0,
    updatedAt: Number(raw.updatedAt) || 0
  }
}

export function normalizeWorkQuery(raw = {}) {
  const source: any = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const parsed = Math.floor(Number(source.limit))
  const limit =
    Number.isFinite(parsed) && parsed > 0 ? Math.min(WORK_LIMITS.limitMax, parsed) : WORK_LIMITS.limitDefault
  const parsedOffset = Math.floor(Number(source.offset))
  const offset = Number.isFinite(parsedOffset) && parsedOffset > 0 ? parsedOffset : 0
  return {
    limit,
    offset,
    source: isWorkSource(source.source) ? source.source : ''
  }
}
