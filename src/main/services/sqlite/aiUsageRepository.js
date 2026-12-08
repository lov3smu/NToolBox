import { log } from '../../utils'
import { getStorage } from './index.js'
import {
  clampLimit,
  countRows,
  createWriteQueue,
  insertStatement,
  makeId,
  retentionStatement
} from './repositoryKit.js'
import { TABLE_COLUMNS } from './tableCatalog.js'

const MAX_READ_EVENTS = 50000
const DEFAULT_RETENTION_DAYS = 180
const DEFAULT_MAX_EVENTS = 20000
const EVENT_COLUMNS = TABLE_COLUMNS.ai_usage_events

const enqueue = createWriteQueue()

function toAmount(value) {
  const amount = Number(value)
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 1000000) / 1000000 : 0
}

function toCount(value) {
  const count = Math.floor(Number(value))
  return Number.isFinite(count) && count > 0 ? count : 0
}

function rowToEvent(row) {
  return {
    id: row.id,
    source: row.source || '',
    provider: row.provider || '',
    model: row.model || '',
    sessionId: row.session_id || '',
    promptTokens: Number(row.prompt_tokens) || 0,
    completionTokens: Number(row.completion_tokens) || 0,
    totalTokens: Number(row.total_tokens) || 0,
    calls: Number(row.calls) || 0,
    costUSD: Number(row.cost_usd) || 0,
    createdAt: Number(row.created_at) || 0
  }
}

export async function insertAiUsageEvent(event) {
  if (!event || typeof event !== 'object') return null
  const now = Date.now()
  const record = {
    id: makeId('use'),
    source: String(event.source || 'inline').slice(0, 40),
    provider: String(event.provider || '').slice(0, 80),
    model: String(event.model || '').slice(0, 120),
    sessionId: String(event.sessionId || '').slice(0, 120),
    promptTokens: toCount(event.promptTokens),
    completionTokens: toCount(event.completionTokens),
    totalTokens: toCount(event.totalTokens),
    calls: toCount(event.calls),
    costUSD: toAmount(event.costUSD),
    createdAt: Math.max(0, Number(event.createdAt) || now)
  }
  return enqueue(async () => {
    const db = await getStorage()
    const statement = insertStatement(
      'ai_usage_events',
      {
        id: record.id,
        source: record.source,
        provider: record.provider,
        model: record.model,
        session_id: record.sessionId,
        prompt_tokens: record.promptTokens,
        completion_tokens: record.completionTokens,
        total_tokens: record.totalTokens,
        calls: record.calls,
        cost_usd: record.costUSD,
        created_at: record.createdAt,
        updated_at: now
      },
      EVENT_COLUMNS
    )
    await db.run(statement.sql, statement.params)
    return record
  })
}

export async function loadAiUsageEvents({ since = 0, limit = DEFAULT_MAX_EVENTS } = {}) {
  try {
    const db = await getStorage()
    const rows = await db.all(`SELECT * FROM ai_usage_events WHERE created_at >= ? ORDER BY created_at DESC LIMIT ?`, [
      Math.max(0, Number(since) || 0),
      clampLimit(limit, 1, MAX_READ_EVENTS)
    ])
    return (rows || []).map(rowToEvent)
  } catch (error) {
    log.warn('读取 AI 用量记录失败:', error.message)
    return []
  }
}

export async function countAiUsageEvents() {
  try {
    const db = await getStorage()
    return await countRows(db, 'ai_usage_events')
  } catch {
    return 0
  }
}

export async function pruneAiUsageEvents({
  retentionDays = DEFAULT_RETENTION_DAYS,
  maxEvents = DEFAULT_MAX_EVENTS,
  now = Date.now()
} = {}) {
  const days = Math.min(3650, Math.max(1, Math.floor(Number(retentionDays)) || DEFAULT_RETENTION_DAYS))
  const cap = Math.min(100000, Math.max(1000, Math.floor(Number(maxEvents)) || DEFAULT_MAX_EVENTS))
  const cutoff = Math.max(0, Number(now) || Date.now()) - days * 86400000
  return enqueue(async () => {
    const db = await getStorage()
    const expired = await db.run('DELETE FROM ai_usage_events WHERE created_at < ?', [cutoff])
    const overflow = retentionStatement('ai_usage_events', { orderBy: 'created_at DESC', limit: cap })
    const result = await db.run(overflow.sql, overflow.params)
    return (Number(expired?.changes) || 0) + (Number(result?.changes) || 0)
  })
}
