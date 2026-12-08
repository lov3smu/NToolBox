export const COST_REPORT_RANGES = Object.freeze([
  { value: 'all', label: '全部时间' },
  { value: '30', label: '最近 30 天' },
  { value: '7', label: '最近 7 天' }
])

export const AI_USAGE_SOURCES = Object.freeze([
  { value: 'chat', label: '对话' },
  { value: 'inline', label: '就地 AI' },
  { value: 'recipe', label: 'Recipe' },
  { value: 'automation', label: '自动化' },
  { value: 'scheduled', label: '定时任务' },
  { value: 'sql', label: 'SQL 生成' }
])

const RANGE_VALUES = new Set(COST_REPORT_RANGES.map((item) => item.value))
const SOURCE_VALUES = new Set(AI_USAGE_SOURCES.map((item) => item.value))

export function normalizeCostRange(value = undefined) {
  const normalized = value === null || value === undefined ? '' : String(value)
  return RANGE_VALUES.has(normalized) ? normalized : 'all'
}

export function normalizeAiUsageSource(value = undefined) {
  const normalized = value === null || value === undefined ? '' : String(value)
  return SOURCE_VALUES.has(normalized) ? normalized : 'inline'
}

export function aiUsageSourceLabel(value) {
  const source = normalizeAiUsageSource(value)
  return AI_USAGE_SOURCES.find((item) => item.value === source)?.label || source
}

function usageNumbers(usage) {
  const source = usage && typeof usage === 'object' ? usage : {}
  const promptTokens = Math.max(0, Number(source.prompt_tokens) || 0)
  const completionTokens = Math.max(0, Number(source.completion_tokens) || 0)
  const totalTokens = Math.max(0, Number(source.total_tokens) || promptTokens + completionTokens)
  const calls = Math.max(0, Number(source.calls) || 0)
  const costUSD = Math.max(0, Number(source.costUSD) || 0)
  return { promptTokens, completionTokens, totalTokens, calls, costUSD }
}

function emptyTotal() {
  return { sessions: 0, costUSD: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, calls: 0 }
}

function roundCost(value) {
  return Math.round((Number(value) || 0) * 1000000) / 1000000
}

export function buildCostReport(sessions, { range = 'all', now = Date.now(), maxSessions = 60 } = {}) {
  const normalizedRange = normalizeCostRange(range)
  const days = normalizedRange === 'all' ? 0 : Number(normalizedRange)
  const cutoff = days ? now - days * 86400000 : 0
  const total = emptyTotal()
  const workspaceMap = new Map()
  const rows: any[] = []

  for (const session of Array.isArray(sessions) ? sessions : []) {
    if (!session || typeof session !== 'object') continue
    const numbers = usageNumbers(session.usage)
    if (!numbers.calls && !numbers.totalTokens && !numbers.costUSD) continue
    const updatedAt = Math.max(0, Number(session.updatedAt) || 0)
    if (cutoff && updatedAt < cutoff) continue

    const workspace = typeof session.workspace === 'string' ? session.workspace : ''
    const row = {
      id: typeof session.id === 'string' ? session.id : '',
      title: typeof session.title === 'string' ? session.title : '',
      workspace,
      provider: typeof session.provider === 'string' ? session.provider : '',
      model: typeof session.model === 'string' ? session.model : '',
      updatedAt,
      costUSD: numbers.costUSD,
      promptTokens: numbers.promptTokens,
      completionTokens: numbers.completionTokens,
      totalTokens: numbers.totalTokens,
      calls: numbers.calls
    }
    rows.push(row)

    total.sessions += 1
    total.costUSD += numbers.costUSD
    total.promptTokens += numbers.promptTokens
    total.completionTokens += numbers.completionTokens
    total.totalTokens += numbers.totalTokens
    total.calls += numbers.calls

    const bucket = workspaceMap.get(workspace) || {
      workspace,
      sessions: 0,
      costUSD: 0,
      totalTokens: 0,
      calls: 0
    }
    bucket.sessions += 1
    bucket.costUSD += numbers.costUSD
    bucket.totalTokens += numbers.totalTokens
    bucket.calls += numbers.calls
    workspaceMap.set(workspace, bucket)
  }

  rows.sort((a, b) => b.costUSD - a.costUSD || b.totalTokens - a.totalTokens || b.updatedAt - a.updatedAt)
  const workspaces = [...workspaceMap.values()].sort(
    (a, b) => b.costUSD - a.costUSD || b.totalTokens - a.totalTokens || a.workspace.localeCompare(b.workspace)
  )
  total.costUSD = roundCost(total.costUSD)
  for (const bucket of workspaces) bucket.costUSD = roundCost(bucket.costUSD)

  const limit = Math.max(1, Math.floor(Number(maxSessions)) || 60)
  return {
    range: normalizedRange,
    total,
    sessions: rows.slice(0, limit),
    workspaces,
    truncated: rows.length > limit
  }
}

export function buildUsageSourceReport(events, { range = 'all', now = Date.now(), excludeSources = [] }: any = {}) {
  const normalizedRange = normalizeCostRange(range)
  const days = normalizedRange === 'all' ? 0 : Number(normalizedRange)
  const cutoff = days ? now - days * 86400000 : 0
  const excluded = new Set((Array.isArray(excludeSources) ? excludeSources : []).map(normalizeAiUsageSource))
  const buckets = new Map()
  const total = { events: 0, calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, costUSD: 0 }

  for (const event of Array.isArray(events) ? events : []) {
    if (!event || typeof event !== 'object') continue
    const source = normalizeAiUsageSource(event.source)
    if (excluded.has(source)) continue
    const createdAt = Math.max(0, Number(event.createdAt) || 0)
    if (cutoff && createdAt < cutoff) continue
    const numbers = usageNumbers({
      prompt_tokens: event.promptTokens,
      completion_tokens: event.completionTokens,
      total_tokens: event.totalTokens,
      calls: event.calls ?? 1,
      costUSD: event.costUSD
    })
    if (!numbers.calls && !numbers.totalTokens && !numbers.costUSD) continue

    const bucket = buckets.get(source) || {
      source,
      events: 0,
      calls: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      costUSD: 0
    }
    bucket.events += 1
    bucket.calls += numbers.calls
    bucket.promptTokens += numbers.promptTokens
    bucket.completionTokens += numbers.completionTokens
    bucket.totalTokens += numbers.totalTokens
    bucket.costUSD += numbers.costUSD
    buckets.set(source, bucket)

    total.events += 1
    total.calls += numbers.calls
    total.promptTokens += numbers.promptTokens
    total.completionTokens += numbers.completionTokens
    total.totalTokens += numbers.totalTokens
    total.costUSD += numbers.costUSD
  }

  const rows = [...buckets.values()].sort(
    (a, b) => b.costUSD - a.costUSD || b.totalTokens - a.totalTokens || a.source.localeCompare(b.source)
  )
  total.costUSD = roundCost(total.costUSD)
  for (const row of rows) row.costUSD = roundCost(row.costUSD)
  return { range: normalizedRange, total, sources: rows }
}
