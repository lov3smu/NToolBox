import { t } from '../i18n'
import { recordDbOperation } from './dbAuditLog'
import { isWriteSqlStatement, maskSqlForAnalysis, redactSqlLiterals } from '../../../shared/sqlStatements'
import { capResultRows } from '../../../shared/databaseClient'
import { getDialect } from './engines/dialect'

export const DEFAULT_LIMIT = 1000
export const MAX_LIMIT = 1000000
export const EXPORT_BATCH_SIZE = 2000
export const DEFAULT_EXPORT_ROWS = 100000
export const TABLE_PAGE_SIZE_LIMIT = 500
export const APPROXIMATE_ROW_THRESHOLD = 200000

const FILTER_OPERATORS = [
  '=',
  '!=',
  '>',
  '>=',
  '<',
  '<=',
  'LIKE',
  'NOT LIKE',
  'IN',
  'NOT IN',
  'IS NULL',
  'IS NOT NULL',
  'BETWEEN'
]

export function quoteIdentifier(value) {
  return `\`${String(value).replace(/`/g, '``')}\``
}

export function quoteTable(database, tableName) {
  return database ? `${quoteIdentifier(database)}.${quoteIdentifier(tableName)}` : quoteIdentifier(tableName)
}

export const READONLY_BLOCK_MESSAGE = t('只读连接不允许执行写操作，请在连接设置中关闭只读模式')

function stripSqlLeadingComments(sql) {
  return String(sql || '').replace(/^(?:\/\*[\s\S]*?\*\/|--[^\n]*(?:\n|$)|#[^\n]*(?:\n|$)|\s)+/g, '')
}

function sqlVerb(sql) {
  const match = /^([a-zA-Z]+)/.exec(stripSqlLeadingComments(String(sql || '').trim()))
  return match ? match[1].toUpperCase() : 'SQL'
}

function hasWriteStatement(sql) {
  return isWriteSqlStatement(sql)
}

export function auditWrite(
  name,
  database,
  action,
  sql,
  result,
  { duration = 0, rows = 0, table = '', source = '' } = {}
) {
  recordDbOperation({
    connection: name,
    database: database || '',
    table,
    action,
    sql,
    success: result?.success !== false,
    duration,
    rows,
    source,
    error: result?.error || '',
    readonlyBlocked: result?.readonlyBlocked === true || String(result?.error || '').includes(READONLY_BLOCK_MESSAGE)
  })
}

export function auditSqlResult(name, database, sql, result, duration, source) {
  if (hasWriteStatement(sql)) {
    auditWrite(name, database, sqlVerb(sql), sql, result, {
      duration,
      rows: result?.affectedRows ?? result?.rowCount ?? 0,
      source
    })
  }
  return result
}

export function readOnlyBlock(entry, sql) {
  if (!entry?.config?.readOnly) return null
  return isWriteSqlStatement(sql) ? READONLY_BLOCK_MESSAGE : null
}

function toQueryTimeoutSeconds(seconds) {
  const value = Number(seconds)
  if (!Number.isFinite(value) || value <= 0) return 0
  return Math.min(3600, Math.floor(value))
}

function toQueryTimeout(seconds) {
  return toQueryTimeoutSeconds(seconds) * 1000
}

// 连接设置中的读取/写入超时作为语句级上限；与调用方/全局超时取较小值
export function resolveConnectionTimeout(config, kind, timeoutSeconds) {
  const base = toQueryTimeoutSeconds(timeoutSeconds)
  const connectionTimeout = toQueryTimeoutSeconds(kind === 'write' ? config?.writeTimeout : config?.readTimeout)
  if (!connectionTimeout) return base
  return base > 0 ? Math.min(base, connectionTimeout) : connectionTimeout
}

export function resolveSqlTimeout(config, sql, timeoutSeconds) {
  return resolveConnectionTimeout(config, isWriteSqlStatement(sql) ? 'write' : 'read', timeoutSeconds)
}

export function runQuery(conn, sql, params: any[] = [], timeoutSeconds) {
  const timeout = toQueryTimeout(timeoutSeconds)
  return timeout ? conn.query({ sql, timeout }, params) : conn.query(sql, params)
}

function normalizeFields(fields: any[] = []) {
  return fields.map((field) => ({
    name: field.name,
    columnType: field.columnType ?? 0
  }))
}

export function addLimitToQuery(sql, limit) {
  const trimmed = sql.trim().replace(/;\s*$/, '')
  // 只分析去掉字符串/注释后的 SQL，避免把字面量里的 LIMIT 误认为已有上限
  const masked = maskSqlForAnalysis(trimmed)
  if (!/^\s*SELECT\b/i.test(masked) || /\bLIMIT\b/i.test(masked)) {
    return trimmed
  }
  return `${trimmed} LIMIT ${limit}`
}

export function normalizeResult(rows, fields, duration) {
  if (Array.isArray(rows)) {
    const capped = capResultRows(rows)
    return {
      success: true,
      rows: capped.rows,
      fields: normalizeFields(fields),
      duration,
      rowCount: capped.rows.length,
      isSelect: true,
      ...(capped.truncated ? { truncated: true, fetchedRows: capped.fetchedRows } : {})
    }
  }

  return {
    success: true,
    rows: [],
    fields: [],
    duration,
    rowCount: rows?.affectedRows ?? 0,
    affectedRows: rows?.affectedRows ?? 0,
    changedRows: rows?.changedRows ?? 0,
    insertId: rows?.insertId ?? 0,
    isSelect: false,
    info: rows?.info || ''
  }
}

export function toErrorResult(error, fallbackMessage) {
  return {
    success: false,
    error: redactSqlLiterals(error.message || fallbackMessage),
    code: error.code,
    sql: typeof error.sql === 'string' ? redactSqlLiterals(error.sql) : undefined,
    position: error.position,
    errno: error.errno,
    sqlState: error.sqlState
  }
}

export function assertColumnName(value, label = t('字段')) {
  if (!value || typeof value !== 'string') {
    throw new Error(t('{p0}不能为空', { p0: label }))
  }
  return value
}

export function escapeLikePattern(value) {
  return String(value).replace(/([\\%_])/g, '\\$1')
}

export async function loadColumns(conn, database, tableName) {
  const [rows] = await conn.query(
    `SELECT COLUMN_NAME AS name, DATA_TYPE AS dataType, COLUMN_TYPE AS columnType,
            IS_NULLABLE AS nullable, COLUMN_DEFAULT AS defaultValue, EXTRA AS extra,
            COLUMN_KEY AS columnKey, COLUMN_COMMENT AS comment, ORDINAL_POSITION AS position
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
     ORDER BY ORDINAL_POSITION`,
    [database, tableName]
  )
  return rows.map((row) => ({
    name: row.name,
    dataType: row.dataType,
    columnType: row.columnType,
    nullable: row.nullable === 'YES',
    defaultValue: row.defaultValue,
    extra: row.extra || '',
    columnKey: row.columnKey || '',
    comment: row.comment || '',
    position: row.position,
    autoIncrement: /auto_increment/i.test(row.extra || '')
  }))
}

export async function loadPrimaryKeys(conn, database, tableName) {
  const [rows] = await conn.query(
    `SELECT COLUMN_NAME AS name
     FROM information_schema.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_NAME = 'PRIMARY'
     ORDER BY ORDINAL_POSITION`,
    [database, tableName]
  )
  return rows.map((row) => row.name)
}

function buildFilterClause(filter, columnNames, dialect) {
  const field = assertColumnName(filter?.field, t('筛选字段'))
  if (!columnNames.has(field)) {
    throw new Error(t('无效的筛选字段: {p0}', { p0: field }))
  }

  const operator = String(filter.operator || '=').toUpperCase()
  if (!FILTER_OPERATORS.includes(operator)) {
    throw new Error(t('不支持的筛选运算符: {p0}', { p0: filter.operator }))
  }

  const column = dialect.quote(field)
  const value = filter.value === undefined ? null : filter.value

  if (operator === 'IS NULL' || operator === 'IS NOT NULL') {
    return { sql: `${column} ${operator}`, params: [] }
  }

  if (operator === 'IN' || operator === 'NOT IN') {
    const values = Array.isArray(value)
      ? value
      : String(value ?? '')
          .split(',')
          .map((item) => item.trim())
          .filter((item) => item !== '')
    if (!values.length) {
      throw new Error(t('筛选字段 {p0} 的取值不能为空', { p0: field }))
    }
    return {
      sql: `${column} ${operator} (${values.map(() => '?').join(', ')})`,
      params: values
    }
  }

  if (operator === 'BETWEEN') {
    const values = Array.isArray(value) ? value : [value?.start, value?.end]
    return {
      sql: `${column} BETWEEN ? AND ?`,
      params: [values[0] ?? null, values[1] ?? null]
    }
  }

  if (operator === 'LIKE' || operator === 'NOT LIKE') {
    return { sql: `${dialect.castText(column)} ${operator} ?`, params: [value ?? ''] }
  }

  return { sql: `${column} ${operator} ?`, params: [value] }
}

const MAX_FILTER_GROUP_DEPTH = 5

function isFilterGroupNode(node) {
  return Boolean(node) && typeof node === 'object' && Array.isArray(node.children)
}

function buildFilterNode(node, columnNames, dialect, defaultLogic, depth) {
  if (isFilterGroupNode(node)) {
    if (depth >= MAX_FILTER_GROUP_DEPTH) {
      throw new Error(t('筛选分组嵌套层级过深'))
    }
    const inner = buildFilterNodes(node.children, columnNames, dialect, defaultLogic, depth + 1)
    if (!inner) return null
    return { sql: inner.parenthesized ? inner.sql : `(${inner.sql})`, params: inner.params, parenthesized: true }
  }
  const clause = buildFilterClause(node, columnNames, dialect)
  return clause ? { ...clause, parenthesized: false } : null
}

function buildFilterNodes(nodes, columnNames, dialect, defaultLogic, depth) {
  let expression = ''
  const params: any[] = []
  let count = 0
  let parenthesized = false

  for (const node of Array.isArray(nodes) ? nodes : []) {
    const clause = buildFilterNode(node, columnNames, dialect, defaultLogic, depth)
    if (!clause) continue
    if (!expression) {
      expression = clause.sql
      parenthesized = clause.parenthesized
    } else {
      const connector = String(node?.connector || defaultLogic || 'AND').toUpperCase() === 'OR' ? 'OR' : 'AND'
      expression = `(${expression} ${connector} ${clause.sql})`
      parenthesized = true
    }
    count += 1
    params.push(...clause.params)
  }

  return count ? { sql: expression, params, parenthesized } : null
}

export function buildWhereClause(columns, options: any = {}, dialect = getDialect('mysql')) {
  const columnNames = new Set(columns.map((column) => column.name))
  const root = buildFilterNodes(options.filters, columnNames, dialect, options.logic, 0)
  let expression = root?.sql || ''
  const params = root?.params || []

  const keyword = typeof options.search === 'string' ? options.search.trim() : ''
  if (keyword) {
    const searchColumns = Array.isArray(options.searchColumns)
      ? options.searchColumns.filter((name) => columnNames.has(name))
      : columns.map((column) => column.name)
    const effectiveColumns = searchColumns.length > 0 ? searchColumns : columns.map((column) => column.name)
    const pattern = `%${escapeLikePattern(keyword)}%`
    const searchParts = effectiveColumns.map((name) => `${dialect.castText(dialect.quote(name))} LIKE ?`)
    const searchSql = `(${searchParts.join(' OR ')})`
    params.push(...effectiveColumns.map(() => pattern))
    expression = expression ? `(${expression} AND ${searchSql})` : searchSql
  }

  return {
    whereSql: expression ? ` WHERE ${expression}` : '',
    params
  }
}

export function buildOrderBy(columns, sort, dialect = getDialect('mysql')) {
  const columnNames = new Set(columns.map((column) => column.name))
  const entries = Array.isArray(sort) ? sort : sort ? [sort] : []
  const parts: any[] = []

  for (const item of entries) {
    const field = item?.field || item?.column
    if (!field || !columnNames.has(field)) continue
    const order = String(item.order || 'ASC').toUpperCase() === 'DESC' ? 'DESC' : 'ASC'
    parts.push(`${dialect.quote(field)} ${order}`)
  }

  return parts.length ? ` ORDER BY ${parts.join(', ')}` : ''
}

export async function optionalQuery(conn, sql) {
  try {
    const [rows] = await conn.query(sql)
    return rows
  } catch {
    return null
  }
}
