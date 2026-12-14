import {
  WORK_OUTPUT_LIMITS,
  normalizeWorkOutput,
  type WorkOutput,
  type NormalizedWorkOutput
} from '../../../shared/workOutputs'
import { getStorage } from './index'
import {
  clampLimit,
  createWriteQueue,
  escapeLike,
  insertStatement,
  parseJsonObject,
  queryPage,
  resolvePage
} from './repositoryKit'
import { TABLE_COLUMNS, cascadeDeleteStatements } from './tableCatalog'

const OUTPUT_COLUMNS = TABLE_COLUMNS.work_outputs
const FTS_COLUMNS = TABLE_COLUMNS.work_outputs_fts
const WRITE_COLUMNS = OUTPUT_COLUMNS.filter((column) => column !== 'id' && column !== 'created_at')
const enqueue = createWriteQueue()

function parseFiles(raw) {
  const value = parseJsonObject(raw, [])
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item.trim()) : []
}

function rowToOutput(row): WorkOutput | null {
  if (!row?.id) return null
  return {
    id: String(row.id),
    source: String(row.source || ''),
    sourceId: String(row.source_id || ''),
    runId: String(row.run_id || ''),
    kind: String(row.kind || 'text'),
    title: String(row.title || ''),
    content: String(row.content || ''),
    excerpt: String(row.excerpt || ''),
    status: String(row.status || ''),
    workspace: String(row.workspace || ''),
    files: parseFiles(row.files_json),
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0
  }
}

function outputToRow(output) {
  return {
    id: output.id,
    source: output.source,
    source_id: output.sourceId,
    run_id: output.runId,
    kind: output.kind,
    title: output.title,
    content: output.content,
    excerpt: output.excerpt,
    status: output.status,
    workspace: output.workspace,
    files_json: JSON.stringify(output.files || []),
    created_at: output.createdAt,
    updated_at: output.updatedAt
  }
}

export async function saveWorkOutput(raw) {
  const normalized = normalizeWorkOutput(raw)
  if (!normalized) return null
  return enqueue(async () => {
    const db = await getStorage()
    let id = normalized.id
    let createdAt = normalized.createdAt
    if (normalized.sourceId && normalized.runId) {
      const existing = await db.get(
        'SELECT id, created_at FROM work_outputs WHERE source = ? AND source_id = ? AND run_id = ? LIMIT 1',
        [normalized.source, normalized.sourceId, normalized.runId]
      )
      if (existing?.id) {
        id = String(existing.id)
        createdAt = Number(existing.created_at) || createdAt
      }
    }
    const output = { ...normalized, id, createdAt }
    const row = outputToRow(output)
    const statements = [
      insertStatement('work_outputs', row, OUTPUT_COLUMNS, {
        conflict: 'id',
        update: WRITE_COLUMNS
      }),
      { type: 'run', sql: 'DELETE FROM work_outputs_fts WHERE output_id = ?', params: [id] },
      insertStatement('work_outputs_fts', { title: output.title, content: output.content, output_id: id }, FTS_COLUMNS)
    ]
    await db.transaction(statements)
    return rowToOutput(row)
  })
}

export async function getWorkOutput(id): Promise<WorkOutput | null> {
  const value = typeof id === 'string' ? id.trim() : ''
  if (!value) return null
  const db = await getStorage()
  const row = await db.get('SELECT * FROM work_outputs WHERE id = ?', [value])
  return rowToOutput(row)
}

export async function listWorkOutputs(options: any = {}) {
  const db = await getStorage()
  const page = resolvePage(options.limit, options.offset, WORK_OUTPUT_LIMITS.listDefault, WORK_OUTPUT_LIMITS.listMax)
  const source = typeof options.source === 'string' ? options.source.trim() : ''
  const sourceId = typeof options.sourceId === 'string' ? options.sourceId.trim() : ''
  const filters = []
  const params = []
  if (source) {
    filters.push('source = ?')
    params.push(source)
  }
  if (sourceId) {
    filters.push('source_id = ?')
    params.push(sourceId)
  }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : ''
  const result = await queryPage(db, {
    table: 'work_outputs',
    where,
    params,
    orderBy: 'created_at DESC, id DESC',
    size: page.size,
    start: page.start,
    mapRow: rowToOutput
  })
  return { ...result, items: result.items.filter(Boolean) }
}

function normalizeTokens(keyword) {
  return String(keyword || '')
    .trim()
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean)
    .slice(0, 8)
}

function mapRows(rows) {
  const seen = new Set<string>()
  const items: WorkOutput[] = []
  for (const row of Array.isArray(rows) ? rows : []) {
    const output = rowToOutput(row)
    if (!output || seen.has(output.id)) continue
    seen.add(output.id)
    items.push(output)
  }
  return items
}

export async function searchWorkOutputs(keyword, options: any = {}): Promise<WorkOutput[]> {
  const tokens = normalizeTokens(keyword)
  if (!tokens.length) return []
  const limit = clampLimit(options.limit, WORK_OUTPUT_LIMITS.searchDefault, WORK_OUTPUT_LIMITS.searchMax)
  const db = await getStorage()
  const source = typeof options.source === 'string' ? options.source.trim() : ''

  if (tokens.length <= 8 && tokens.every((token) => [...token].length >= 3)) {
    try {
      const match = tokens.map((token) => `"${token.replace(/"/g, '""')}"`).join(' OR ')
      const sourceClause = source ? ' AND w.source = ?' : ''
      const params = [match, ...(source ? [source] : []), limit]
      const rows = await db.all(
        `SELECT w.* FROM work_outputs_fts f
         JOIN work_outputs w ON w.id = f.output_id
         WHERE work_outputs_fts MATCH ?${sourceClause}
         ORDER BY rank
         LIMIT ?`,
        params
      )
      const results = mapRows(rows)
      if (results.length) return results
    } catch {
      // FTS 不可用时由 LIKE 查询兜底
    }
  }

  const clauses = []
  const params = []
  for (const token of tokens) {
    const pattern = `%${escapeLike(token)}%`
    clauses.push("(title LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\' OR excerpt LIKE ? ESCAPE '\\')")
    params.push(pattern, pattern, pattern)
  }
  const sourceClause = source ? ' AND source = ?' : ''
  if (source) params.push(source)
  const rows = await db.all(
    `SELECT * FROM work_outputs WHERE (${clauses.join(' OR ')})${sourceClause} ORDER BY created_at DESC, id DESC LIMIT ?`,
    [...params, limit]
  )
  return mapRows(rows)
}

export async function deleteWorkOutput(id) {
  const value = typeof id === 'string' ? id.trim() : ''
  if (!value) return false
  return enqueue(async () => {
    const db = await getStorage()
    const statements = cascadeDeleteStatements('work_outputs', value)
    if (!statements.length) return false
    await db.transaction(statements)
    return true
  })
}

export async function pruneWorkOutputs(options: any = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now()
  const retentionDays = Number.isFinite(options.retentionDays)
    ? Math.max(0, options.retentionDays)
    : WORK_OUTPUT_LIMITS.retentionDays
  const max = Number.isFinite(options.max) ? Math.max(0, Math.floor(options.max)) : WORK_OUTPUT_LIMITS.retentionCount
  return enqueue(async () => {
    const db = await getStorage()
    const ids = new Set<string>()
    if (retentionDays > 0) {
      const cutoff = now - retentionDays * 24 * 60 * 60 * 1000
      const stale = await db.all('SELECT id FROM work_outputs WHERE created_at < ?', [cutoff])
      for (const row of stale || []) ids.add(String(row.id))
    }
    if (max > 0) {
      const overflow = await db.all('SELECT id FROM work_outputs ORDER BY created_at DESC, id DESC LIMIT -1 OFFSET ?', [
        max
      ])
      for (const row of overflow || []) ids.add(String(row.id))
    }
    if (!ids.size) return 0
    const statements = []
    for (const id of ids) statements.push(...cascadeDeleteStatements('work_outputs', id))
    await db.transaction(statements)
    return ids.size
  })
}

export type { NormalizedWorkOutput }
