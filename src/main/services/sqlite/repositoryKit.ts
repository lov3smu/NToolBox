// 软件自有表的通用仓储原语：串行写队列、分页、插入/保留裁剪 SQL、app_state 与 JSON 行工具
// 仅服务于内部调用方，表名/排序/过滤片段必须来自代码常量，不得拼接用户输入
import { getStorage } from './index'

export function createWriteQueue() {
  let tail: Promise<unknown> = Promise.resolve()
  return function enqueue<T>(task: () => Promise<T> | T): Promise<T> {
    const run = tail.catch(() => {}).then(task)
    tail = run.catch(() => {})
    return run
  }
}

export function createStorageWriter() {
  const enqueue = createWriteQueue()
  return (handler) => enqueue(async () => handler(await getStorage()))
}

export function clampLimit(value, fallback, max) {
  const size = Math.floor(Number(value))
  if (!Number.isFinite(size) || size <= 0) return fallback
  return Math.min(size, max)
}

export function normalizeOffset(value) {
  return Math.max(0, Math.floor(Number(value)) || 0)
}

export function resolvePage(limit, offset, fallback, max) {
  return { size: clampLimit(limit, fallback, max), start: normalizeOffset(offset) }
}

export function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

export function parseJsonObject(raw, fallback: any = {}) {
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : fallback
  } catch {
    return fallback
  }
}

export function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, '\\$&')
}

export async function countRows(db, table, where = '', params: any[] = []) {
  const row = await db.get(`SELECT COUNT(*) AS total FROM ${table}${where ? ` ${where}` : ''}`, params)
  return Number(row?.total) || 0
}

export async function queryPage(db, { table, where = '', params = [], orderBy, size, start = 0, mapRow }) {
  const clause = where ? ` ${where}` : ''
  const [total, rows] = await Promise.all([
    countRows(db, table, where, params),
    db.all(`SELECT * FROM ${table}${clause} ORDER BY ${orderBy} LIMIT ? OFFSET ?`, [...params, size, start])
  ])
  return {
    items: mapRow ? rows.map(mapRow) : rows,
    total,
    hasMore: start + rows.length < total
  }
}

export function insertStatement(table, row, columns, { conflict = '', update = columns, mode = 'insert' }: any = {}) {
  const verb = mode === 'ignore' ? 'INSERT OR IGNORE' : mode === 'replace' ? 'INSERT OR REPLACE' : 'INSERT'
  const placeholders = columns.map(() => '?').join(', ')
  let sql = `${verb} INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`
  if (conflict) {
    const targets = Array.isArray(conflict) ? conflict : [conflict]
    const assignments = update
      .filter((column) => !targets.includes(column))
      .map((column) => `${column} = excluded.${column}`)
    if (assignments.length) sql += ` ON CONFLICT(${targets.join(', ')}) DO UPDATE SET ${assignments.join(', ')}`
  }
  return { type: 'run', sql, params: columns.map((column) => row[column]) }
}

export function retentionStatement(
  table,
  { orderBy, limit, filter = '', filterParams = [], innerFilter = filter, innerParams = filterParams }
) {
  const outer = filter ? `WHERE ${filter} AND` : 'WHERE'
  const inner = innerFilter ? `WHERE ${innerFilter}` : ''
  return {
    type: 'run',
    sql: `DELETE FROM ${table} ${outer} id NOT IN (
      SELECT id FROM ${table} ${inner} ORDER BY ${orderBy} LIMIT ?
    )`,
    params: [...filterParams, ...innerParams, limit]
  }
}

export async function getAppStateValue(db, key) {
  const row = await db.get('SELECT value FROM app_state WHERE key = ?', [key])
  return row?.value ?? null
}

export function appStateStatement(key, value, now = Date.now()) {
  return {
    type: 'run',
    sql: `INSERT INTO app_state (id, key, value, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    params: [key, key, String(value), now, now]
  }
}

export async function setAppStateValue(db, key, value, now = Date.now()) {
  const statement = appStateStatement(key, value, now)
  await db.run(statement.sql, statement.params)
}
