import { getStorage } from './index'
import { createWriteQueue, insertStatement, makeId, queryPage, retentionStatement } from './repositoryKit'
import { TABLE_COLUMNS } from './tableCatalog'

const MAX_QUERY_LIMIT = 1000
const AUDIT_COLUMNS = TABLE_COLUMNS.db_audit_log

const enqueue = createWriteQueue()

function rowToRecord(row) {
  return {
    id: row.id,
    time: Number(row.created_at) || 0,
    connection: row.connection || '',
    database: row.database_name || '',
    table: row.table_name || '',
    action: row.action || '',
    sql: row.sql || '',
    success: Number(row.success) === 1,
    duration: Number(row.duration) || 0,
    rows: Number(row.row_count) || 0,
    source: row.source || '',
    error: row.error || '',
    readonlyBlocked: Number(row.readonly_blocked) === 1
  }
}

function auditRow(record) {
  const time = Number(record.time) || Date.now()
  return {
    id: String(record.id || makeId('aud')),
    connection: String(record.connection || ''),
    database_name: String(record.database || ''),
    table_name: String(record.table || ''),
    action: String(record.action || ''),
    sql: String(record.sql || ''),
    success: record.success === false ? 0 : 1,
    duration: Number(record.duration) || 0,
    row_count: Number(record.rows) || 0,
    source: String(record.source || ''),
    error: String(record.error || ''),
    readonly_blocked: record.readonlyBlocked === true ? 1 : 0,
    created_at: time,
    updated_at: time
  }
}

function auditStatement(record) {
  return insertStatement('db_audit_log', auditRow(record), AUDIT_COLUMNS, { mode: 'replace' })
}

async function pruneTo(db, maxRows) {
  const cap = Math.max(1, Math.floor(Number(maxRows)) || 0)
  if (cap <= 0) return
  const statement = retentionStatement('db_audit_log', { orderBy: 'created_at DESC, id DESC', limit: cap })
  await db.run(statement.sql, statement.params)
}

export function insertAuditRecord(record, maxRows) {
  return enqueue(async () => {
    const db = await getStorage()
    const statement = auditStatement(record)
    await db.run(statement.sql, statement.params)
    await pruneTo(db, maxRows)
  })
}

export function pruneAuditRecords(maxRows) {
  return enqueue(async () => {
    const db = await getStorage()
    await pruneTo(db, maxRows)
  })
}

export async function pruneAuditRecordsBefore(cutoff) {
  const threshold = Number(cutoff)
  if (!Number.isFinite(threshold)) return 0
  return enqueue(async () => {
    const db = await getStorage()
    const result: any = await db.run('DELETE FROM db_audit_log WHERE created_at < ?', [threshold])
    return Number(result?.changes) || 0
  })
}

export function insertAuditRecords(records) {
  if (!Array.isArray(records) || records.length === 0) return Promise.resolve(0)
  return enqueue(async () => {
    const db = await getStorage()
    await db.transaction(records.map((record) => auditStatement(record)))
    return records.length
  })
}

export async function countAuditRecords() {
  const db = await getStorage()
  const row = await db.get('SELECT COUNT(*) AS total FROM db_audit_log', [])
  return Number(row?.total) || 0
}

export async function listAuditRecords({ limit = 200, connection = '', keyword = '' }: any = {}) {
  const db = await getStorage()
  const size = Math.min(MAX_QUERY_LIMIT, Math.max(1, Math.floor(Number(limit)) || 200))
  const filters: any[] = []
  const params: any[] = []
  if (connection) {
    filters.push('connection = ?')
    params.push(connection)
  }
  if (keyword) {
    const like = `%${keyword}%`
    filters.push('(sql LIKE ? OR table_name LIKE ? OR action LIKE ? OR database_name LIKE ?)')
    params.push(like, like, like, like)
  }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : ''
  const page = await queryPage(db, {
    table: 'db_audit_log',
    where,
    params,
    orderBy: 'created_at DESC, id DESC',
    size,
    mapRow: rowToRecord
  })
  return { entries: page.items, scanned: page.total }
}

export function clearAuditRecords() {
  return enqueue(async () => {
    const db = await getStorage()
    await db.run('DELETE FROM db_audit_log', [])
  })
}
