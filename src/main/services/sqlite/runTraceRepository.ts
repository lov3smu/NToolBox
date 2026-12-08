// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { getStorage } from './index'
import { countRows, createWriteQueue, insertStatement, queryPage, resolvePage } from './repositoryKit'
import { TABLE_COLUMNS } from './tableCatalog'

const DEFAULT_LIMIT = 30
const MAX_LIMIT = 200
const TRACE_COLUMNS = TABLE_COLUMNS.run_traces

const enqueue = createWriteQueue()

function traceRow(row) {
  const now = Date.now()
  const startedAt = Number(row.startedAt) || now
  const endedAt = Number.isFinite(Number(row.endedAt)) ? Number(row.endedAt) : null
  return {
    id: String(row.id || ''),
    started_at: startedAt,
    ended_at: endedAt,
    duration_ms: Number(row.durationMs) || 0,
    status: String(row.status || ''),
    termination: String(row.termination || ''),
    goal: String(row.goal || ''),
    workspace: String(row.workspace || ''),
    conversation_id: String(row.conversationId || ''),
    provider: String(row.provider || ''),
    model: String(row.model || ''),
    tool_calls: Number(row.toolCalls) || 0,
    error: String(row.error || ''),
    file_path: String(row.filePath || ''),
    created_at: startedAt,
    updated_at: endedAt || startedAt
  }
}

function fromRow(row) {
  return {
    id: row.id,
    startedAt: Number(row.started_at) || 0,
    endedAt: Number(row.ended_at) || null,
    durationMs: Number(row.duration_ms) || 0,
    status: row.status,
    termination: row.termination,
    goal: row.goal,
    workspace: row.workspace,
    conversationId: row.conversation_id,
    provider: row.provider,
    model: row.model,
    toolCalls: Number(row.tool_calls) || 0,
    error: row.error,
    filePath: row.file_path
  }
}

function traceStatement(row) {
  return insertStatement('run_traces', traceRow(row), TRACE_COLUMNS, { conflict: 'id' })
}

const STATUS_GROUPS = {
  done: ['goal_reached'],
  stopped: ['cancelled'],
  error: ['error', 'timeout', 'max_steps']
}

export async function upsertRunTrace(row) {
  if (!row || !row.id) return false
  const statement = traceStatement(row)
  return enqueue(async () => {
    const db = await getStorage()
    await db.run(statement.sql, statement.params)
    return true
  })
}

export async function upsertRunTraces(rows) {
  const list = Array.isArray(rows) ? rows.filter((row) => row && row.id) : []
  if (!list.length) return 0
  return enqueue(async () => {
    const db = await getStorage()
    await db.transaction(list.map(traceStatement))
    return list.length
  })
}

export async function listRunTraces({ limit, offset, keyword, status, conversationId, since } = {}) {
  const db = await getStorage()
  const { size, start } = resolvePage(limit, offset, DEFAULT_LIMIT, MAX_LIMIT)
  const filters: any[] = []
  const params: any[] = []
  const search = String(keyword || '')
    .trim()
    .toLowerCase()
  if (search) {
    filters.push('(lower(goal) LIKE ? OR lower(workspace) LIKE ? OR lower(model) LIKE ? OR lower(termination) LIKE ?)')
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`)
  }
  const group = STATUS_GROUPS[status]
  if (group) {
    filters.push(`COALESCE(NULLIF(termination, ''), status) IN (${group.map(() => '?').join(', ')})`)
    params.push(...group)
  }
  if (conversationId) {
    filters.push('conversation_id = ?')
    params.push(String(conversationId))
  }
  if (Number.isFinite(Number(since))) {
    filters.push('started_at >= ?')
    params.push(Number(since))
  }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : ''
  return queryPage(db, {
    table: 'run_traces',
    where,
    params,
    orderBy: 'started_at DESC, id DESC',
    size,
    start,
    mapRow: fromRow
  })
}

export async function runTraceStats({ since } = {}) {
  const db = await getStorage()
  const filters: any[] = []
  const params: any[] = []
  if (Number.isFinite(Number(since))) {
    filters.push('started_at >= ?')
    params.push(Number(since))
  }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : ''
  const [total, rows] = await Promise.all([
    countRows(db, 'run_traces', where, params),
    db.all(`SELECT workspace, COUNT(*) AS count FROM run_traces ${where} GROUP BY workspace`, params)
  ])
  const byWorkspace: any = {}
  for (const row of rows) {
    if (!row.workspace) continue
    byWorkspace[row.workspace] = Number(row.count) || 0
  }
  return { total, byWorkspace }
}

export async function pruneRunTraces(cutoff) {
  const value = Number(cutoff)
  if (!Number.isFinite(value)) return 0
  return enqueue(async () => {
    const db = await getStorage()
    const result = await db.run('DELETE FROM run_traces WHERE started_at < ?', [value])
    return Number(result?.changes) || 0
  })
}

export async function getRunTraceRow(id) {
  const traceId = String(id || '')
  if (!traceId) return null
  const db = await getStorage()
  const row = await db.get('SELECT * FROM run_traces WHERE id = ?', [traceId])
  return row ? fromRow(row) : null
}
