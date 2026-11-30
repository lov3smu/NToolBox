import { getStorage } from './index.js'

const MAX_QUERY_LIMIT = 1000

let writeQueue = Promise.resolve()

function enqueue(task) {
  const run = writeQueue.catch(() => {}).then(task)
  writeQueue = run.catch(() => {})
  return run
}

function makeId() {
  return `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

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

function recordParams(record) {
  const time = Number(record.time) || Date.now()
  return [
    String(record.id || makeId()),
    String(record.connection || ''),
    String(record.database || ''),
    String(record.table || ''),
    String(record.action || ''),
    String(record.sql || ''),
    record.success === false ? 0 : 1,
    Number(record.duration) || 0,
    Number(record.rows) || 0,
    String(record.source || ''),
    String(record.error || ''),
    record.readonlyBlocked === true ? 1 : 0,
    time,
    time
  ]
}

const INSERT_SQL = `INSERT OR REPLACE INTO db_audit_log (
  id, connection, database_name, table_name, action, sql, success, duration,
  row_count, source, error, readonly_blocked, created_at, updated_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`

async function pruneTo(db, maxRows) {
  const cap = Math.max(1, Math.floor(Number(maxRows)) || 0)
  if (cap <= 0) return
  await db.run(
    `DELETE FROM db_audit_log WHERE id NOT IN (
      SELECT id FROM db_audit_log ORDER BY created_at DESC, id DESC LIMIT ?
    )`,
    [cap]
  )
}

export function insertAuditRecord(record, maxRows) {
  return enqueue(async () => {
    const db = await getStorage()
    await db.run(INSERT_SQL, recordParams(record))
    await pruneTo(db, maxRows)
  })
}

export function pruneAuditRecords(maxRows) {
  return enqueue(async () => {
    const db = await getStorage()
    await pruneTo(db, maxRows)
  })
}

export function insertAuditRecords(records) {
  if (!Array.isArray(records) || records.length === 0) return Promise.resolve(0)
  return enqueue(async () => {
    const db = await getStorage()
    await db.transaction(records.map((record) => ({ type: 'run', sql: INSERT_SQL, params: recordParams(record) })))
    return records.length
  })
}

export async function countAuditRecords() {
  const db = await getStorage()
  const row = await db.get('SELECT COUNT(*) AS total FROM db_audit_log', [])
  return Number(row?.total) || 0
}

export async function listAuditRecords({ limit = 200, connection = '', keyword = '' } = {}) {
  const db = await getStorage()
  const size = Math.min(MAX_QUERY_LIMIT, Math.max(1, Math.floor(Number(limit)) || 200))
  const filters = []
  const params = []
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
  const [countRow, rows] = await Promise.all([
    db.get(`SELECT COUNT(*) AS total FROM db_audit_log ${where}`, params),
    db.all(`SELECT * FROM db_audit_log ${where} ORDER BY created_at DESC, id DESC LIMIT ?`, [...params, size])
  ])
  return { entries: rows.map(rowToRecord), scanned: Number(countRow?.total) || 0 }
}

export function clearAuditRecords() {
  return enqueue(async () => {
    const db = await getStorage()
    await db.run('DELETE FROM db_audit_log', [])
  })
}
