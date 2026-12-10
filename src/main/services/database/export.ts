import fs from 'fs'
import { log } from '../../utils'
import { t } from '../i18n'
import { getConfig } from '../config'
import { applyDataMasking, normalizeMaskPresetKeys } from '../../../shared/dataMasking'
import { getEntry } from './state'
import {
  EXPORT_BATCH_SIZE,
  DEFAULT_EXPORT_ROWS,
  loadColumns,
  loadPrimaryKeys,
  buildWhereClause,
  buildOrderBy,
  toErrorResult
} from './helpers'
import { dialectOf, engineOf, openEngineSession, queryEngineSession, tableRefOf } from './engines/index'
import { loadEngineColumns, loadEnginePrimaryKeys } from './engines/tableData'
import { listJdbcTables } from './engines/jdbc'
import { getPostgresTableMeta, listPostgresTables } from './engines/postgres'
import { getSqliteTableMeta, listSqliteTables } from './engines/sqlite'

function resolveMaxRows(value) {
  return Math.max(1, Number(value) || Number(getConfig().database.export_default_rows) || DEFAULT_EXPORT_ROWS)
}

const CSV_DELIMITERS = [',', ';', '\t', '|']

function normalizeCsvDelimiter(value) {
  return CSV_DELIMITERS.includes(value) ? value : ','
}

const CSV_FORMULA_PREFIXES = new Set(['=', '+', '-', '@', '\t', '\r'])

function formatCsvCell(value, delimiter = ',') {
  if (value === null || value === undefined) return ''
  const text = value instanceof Date ? value.toISOString() : String(value)
  // 防止 Excel 把单元格当成公式执行
  const guarded =
    typeof value !== 'number' && typeof value !== 'bigint' && CSV_FORMULA_PREFIXES.has(text[0]) ? `'${text}` : text
  return guarded.includes(delimiter) || /["\n\r]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded
}

function resolveCsvOptions(options: any = {}) {
  return {
    delimiter: normalizeCsvDelimiter(options.delimiter),
    header: options.header !== false
  }
}

function withBomPrefix(content, options) {
  return options.encoding === 'utf8bom' && !content.startsWith('\uFEFF') ? `\uFEFF${content}` : content
}

function formatMarkdownCell(value) {
  if (value === null || value === undefined) return ''
  return String(value).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
}

function formatSqlValue(value, engine) {
  if (value === null || value === undefined) return 'NULL'
  if (typeof value === 'number' || typeof value === 'bigint') return String(value)
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE'
  if (value instanceof Date) return `'${value.toISOString()}'`
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    const hex = Buffer.from(value).toString('hex')
    return engine === 'postgres' ? `decode('${hex}', 'hex')` : `X'${hex}'`
  }
  const text = String(value)
  // MySQL 默认把反斜杠当作转义符，PG/SQLite 使用标准字符串（反斜杠是普通字符）
  return engine === 'mysql' ? `'${text.replace(/\\/g, '\\\\').replace(/'/g, "''")}'` : `'${text.replace(/'/g, "''")}'`
}

function buildOrderSql(primaryKeys, dialect, columns: any[] = []) {
  const names = primaryKeys.length ? primaryKeys : columns.map((column) => column.name)
  return names.length ? ` ORDER BY ${names.map((key) => dialect.quote(key)).join(', ')}` : ''
}

async function queryRows(session, sql, params: any[] = []) {
  const { raw } = await queryEngineSession(session, sql, params)
  return Array.isArray(raw) ? raw : []
}

async function loadSessionColumns(session, entry, database, tableName) {
  if (session.engine === 'mysql') return loadColumns(session.conn, database, tableName)
  return loadEngineColumns(entry, database, tableName)
}

async function loadSessionPrimaryKeys(session, entry, database, tableName) {
  if (session.engine === 'mysql') return loadPrimaryKeys(session.conn, database, tableName)
  return loadEnginePrimaryKeys(entry, database, tableName)
}

async function loadTableDdl(session, entry, database, tableName) {
  const engine = session.engine
  if (engine === 'postgres') return (await getPostgresTableMeta(entry, database, tableName)).ddl
  if (engine === 'sqlite') return (await getSqliteTableMeta(entry, database, tableName)).ddl
  if (engine === 'jdbc') return ''
  const rows = await queryRows(session, `SHOW CREATE TABLE ${tableRefOf(entry, database, tableName)}`)
  return rows[0]?.['Create Table'] || ''
}

async function loadBaseTables(session, entry, database) {
  const engine = engineOf(entry)
  if (engine === 'postgres') {
    const { details } = await listPostgresTables(entry, database)
    return details.filter((table) => !table.isView).map((table) => table.name)
  }
  if (engine === 'sqlite') {
    const { details } = listSqliteTables(entry)
    return details.filter((table) => !table.isView).map((table) => table.name)
  }
  if (engine === 'jdbc') {
    const { details } = await listJdbcTables(entry, database)
    return details.filter((table) => !table.isView).map((table) => table.name)
  }
  const rows = await queryRows(
    session,
    `SELECT TABLE_NAME AS name FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME`,
    [database]
  )
  return rows.map((row) => row.name)
}

function normalizeExportFilterNodes(filters) {
  return (Array.isArray(filters) ? filters : [])
    .map((filter) => {
      if (!filter || typeof filter !== 'object') return null
      if (Array.isArray(filter.children)) {
        const children = normalizeExportFilterNodes(filter.children)
        return children.length ? { ...filter, children } : null
      }
      if (!filter.field || !filter.operator) return null
      if (filter.operator === 'BETWEEN' && typeof filter.value === 'string') {
        const [start, end] = filter.value.split(/[,~]/).map((value) => value.trim())
        return { ...filter, value: [start ?? null, end ?? null] }
      }
      return { ...filter }
    })
    .filter(Boolean)
}

function buildExportSqlParts(columns, options, dialect) {
  const { whereSql, params } = buildWhereClause(
    columns,
    { filters: normalizeExportFilterNodes(options.filters), search: options.search },
    dialect
  )
  return { whereSql, params, sortSql: buildOrderBy(columns, options.sort, dialect) }
}

async function* iterateRowBatches(session, entry, database, tableName, maxRows, sqlParts: any = {}) {
  const dialect = dialectOf(entry)
  const primaryKeys = await loadSessionPrimaryKeys(session, entry, database, tableName)
  // 无主键且无排序时按全部字段排序，尽量避免 LIMIT/OFFSET 分页跨页重复或漏行
  const orderColumns =
    !sqlParts.sortSql && !primaryKeys.length ? await loadSessionColumns(session, entry, database, tableName) : []
  const orderSql = sqlParts.sortSql || buildOrderSql(primaryKeys, dialect, orderColumns)
  const whereSql = sqlParts.whereSql || ''
  const params = sqlParts.params || []
  const tableRef = tableRefOf(entry, database, tableName)
  let offset = 0

  while (offset < maxRows) {
    const remaining = maxRows - offset
    const limit = Math.min(EXPORT_BATCH_SIZE, remaining + 1)
    const batch = await queryRows(
      session,
      `SELECT * FROM ${tableRef}${whereSql}${orderSql} LIMIT ${limit} OFFSET ${offset}`,
      params
    )
    if (batch.length > remaining) {
      yield { rows: batch.slice(0, remaining), truncated: true }
      return
    }
    yield { rows: batch, truncated: false }
    if (batch.length < limit) return
    offset += batch.length
  }
}

async function collectRows(session, entry, database, tableName, maxRows, sqlParts: any = {}) {
  const rows: any[] = []
  let truncated = false
  for await (const batch of iterateRowBatches(session, entry, database, tableName, maxRows, sqlParts)) {
    rows.push(...batch.rows)
    truncated = batch.truncated
  }
  return { rows, truncated }
}

export async function exportTableToFile(name, database, tableName, filePath, options: any = {}) {
  const entry = getEntry(name)
  const session = await openEngineSession(entry, database)
  let handle = null
  try {
    const format = String(options.format || 'csv').toLowerCase()
    const maxRows = resolveMaxRows(options.maxRows)
    const engine = engineOf(entry)
    const dialect = dialectOf(entry)
    const tableRef = tableRefOf(entry, database, tableName)
    const columns = await loadSessionColumns(session, entry, database, tableName)
    if (!columns.length) {
      throw new Error(t('表不存在或没有可导出的字段'))
    }
    const columnNames = columns.map((column) => column.name)
    const maskPresets = normalizeMaskPresetKeys(options.maskPresets)
    const maskRows = (rows) => (maskPresets.length ? applyDataMasking(rows, maskPresets).rows : rows)
    const sqlParts = buildExportSqlParts(columns, options, dialect)
    const csvOptions = resolveCsvOptions(options)

    handle = await fs.promises.open(filePath, 'w')
    const write = (text) => handle.write(text)

    if (options.encoding === 'utf8bom') await write('\uFEFF')

    if (format === 'json') {
      await write('[')
    } else if (format === 'sql') {
      if (options.includeStructure) {
        const ddl = await loadTableDdl(session, entry, database, tableName)
        if (ddl)
          await write(
            `DROP TABLE IF EXISTS ${tableRef};\n${ddl.trimEnd().endsWith(';') ? ddl.trimEnd() : `${ddl.trimEnd()};`}\n\n`
          )
      }
    } else if (format === 'markdown') {
      await write(
        `| ${columnNames.map((column) => formatMarkdownCell(column)).join(' | ')} |\n` +
          `| ${columnNames.map(() => '---').join(' | ')} |\n`
      )
    } else if (csvOptions.header) {
      await write(
        `${columnNames.map((column) => formatCsvCell(column, csvOptions.delimiter)).join(csvOptions.delimiter)}\n`
      )
    }

    let rowCount = 0
    let truncated = false
    let firstJsonRow = true
    for await (const batch of iterateRowBatches(session, entry, database, tableName, maxRows, sqlParts)) {
      const rows = maskRows(batch.rows)
      truncated = batch.truncated
      rowCount += rows.length
      if (!rows.length) continue

      if (format === 'json') {
        const chunks = rows.map((row) => {
          const separator = firstJsonRow ? '' : ','
          firstJsonRow = false
          return `${separator}\n  ${JSON.stringify(row)}`
        })
        await write(chunks.join(''))
      } else if (format === 'sql') {
        const prefix = `INSERT INTO ${tableRef} (${columnNames.map((column) => dialect.quote(column)).join(', ')}) VALUES (`
        const values = rows.map(
          (row) => `${prefix}${columnNames.map((column) => formatSqlValue(row[column], engine)).join(', ')});`
        )
        await write(`${values.join('\n')}\n`)
      } else if (format === 'markdown') {
        const lines = rows.map(
          (row) => `| ${columnNames.map((column) => formatMarkdownCell(row[column])).join(' | ')} |`
        )
        await write(`${lines.join('\n')}\n`)
      } else {
        const lines = rows.map((row) =>
          columnNames.map((column) => formatCsvCell(row[column], csvOptions.delimiter)).join(csvOptions.delimiter)
        )
        await write(`${lines.join('\n')}\n`)
      }
    }

    if (format === 'json') await write(firstJsonRow ? ']\n' : '\n]\n')

    return { success: true, filePath, rowCount, truncated }
  } catch (error) {
    log.error('导出表数据失败:', error)
    return toErrorResult(error, t('导出表数据失败'))
  } finally {
    if (handle) await handle.close().catch(() => {})
    session.release()
  }
}

export async function exportTableData(name, database, tableName, options: any = {}) {
  const entry = getEntry(name)
  const session = await openEngineSession(entry, database)
  try {
    const format = String(options.format || 'csv').toLowerCase()
    const maxRows = resolveMaxRows(options.maxRows)
    const engine = engineOf(entry)
    const dialect = dialectOf(entry)
    const tableRef = tableRefOf(entry, database, tableName)

    const columns = await loadSessionColumns(session, entry, database, tableName)
    if (!columns.length) {
      throw new Error(t('表不存在或没有可导出的字段'))
    }
    const collected = await collectRows(
      session,
      entry,
      database,
      tableName,
      maxRows,
      buildExportSqlParts(columns, options, dialect)
    )
    const truncated = collected.truncated
    const maskPresets = normalizeMaskPresetKeys(options.maskPresets)
    const rows = maskPresets.length ? applyDataMasking(collected.rows, maskPresets).rows : collected.rows
    const columnNames = columns.map((column) => column.name)
    const csvOptions = resolveCsvOptions(options)
    let content = ''

    if (format === 'json') {
      content = JSON.stringify(rows, null, 2)
    } else if (format === 'sql') {
      const lines: any[] = []
      if (options.includeStructure) {
        const ddl = await loadTableDdl(session, entry, database, tableName)
        if (ddl) {
          lines.push(`DROP TABLE IF EXISTS ${tableRef};`)
          lines.push(`${ddl}${ddl.trimEnd().endsWith(';') ? '' : ';'}`)
          lines.push('')
        }
      }
      for (const row of rows) {
        lines.push(
          `INSERT INTO ${tableRef} (${columnNames
            .map((column) => dialect.quote(column))
            .join(', ')}) VALUES (${columnNames.map((column) => formatSqlValue(row[column], engine)).join(', ')});`
        )
      }
      content = lines.join('\n')
    } else if (format === 'markdown') {
      const lines = [
        `| ${columnNames.map((column) => formatMarkdownCell(column)).join(' | ')} |`,
        `| ${columnNames.map(() => '---').join(' | ')} |`
      ]
      for (const row of rows) {
        lines.push(`| ${columnNames.map((column) => formatMarkdownCell(row[column])).join(' | ')} |`)
      }
      content = lines.join('\n')
    } else {
      const lines = csvOptions.header
        ? [columnNames.map((column) => formatCsvCell(column, csvOptions.delimiter)).join(csvOptions.delimiter)]
        : []
      for (const row of rows) {
        lines.push(
          columnNames.map((column) => formatCsvCell(row[column], csvOptions.delimiter)).join(csvOptions.delimiter)
        )
      }
      content = lines.join('\n')
    }

    return { success: true, content: withBomPrefix(content, options), rowCount: rows.length, truncated }
  } catch (error) {
    log.error('导出表数据失败:', error)
    return toErrorResult(error, t('导出表数据失败'))
  } finally {
    session.release()
  }
}

export async function exportDatabaseData(name, database, options: any = {}) {
  const entry = getEntry(name)
  const session = await openEngineSession(entry, database)
  try {
    const format = String(options.format || 'sql').toLowerCase()
    const maxRows = resolveMaxRows(options.maxRows)
    const engine = engineOf(entry)
    const dialect = dialectOf(entry)
    const tableRef = (tableName) => tableRefOf(entry, database, tableName)
    const maskPresets = normalizeMaskPresetKeys(options.maskPresets)
    const maskRows = (rows) => (maskPresets.length ? applyDataMasking(rows, maskPresets).rows : rows)

    const tables = await loadBaseTables(session, entry, database)
    if (!tables.length) throw new Error(t('数据库中没有可备份的表'))

    let rowCount = 0
    let truncated = false
    const nextRowCount = (result) => {
      rowCount += result.rows.length
      truncated = truncated || result.truncated
    }

    if (format === 'json') {
      const data = { database, exportedAt: new Date().toISOString(), tables: {} }
      for (const table of tables) {
        const result: any = await collectRows(session, entry, database, table, maxRows)
        nextRowCount(result)
        data.tables[table] = maskRows(result.rows)
      }
      return { success: true, content: JSON.stringify(data, null, 2), rowCount, truncated, tableCount: tables.length }
    }

    if (format === 'sql') {
      const lines = engine === 'mysql' ? ['SET NAMES utf8mb4;', 'SET FOREIGN_KEY_CHECKS=0;', ''] : []
      for (const table of tables) {
        const ddl = await loadTableDdl(session, entry, database, table)
        lines.push(`DROP TABLE IF EXISTS ${tableRef(table)};`)
        if (ddl) lines.push(`${ddl}${ddl.trimEnd().endsWith(';') ? '' : ';'}`)
        const result: any = await collectRows(session, entry, database, table, maxRows)
        const maskedRows = maskRows(result.rows)
        const columnNames = maskedRows.length ? Object.keys(maskedRows[0]) : []
        for (const row of maskedRows) {
          lines.push(
            `INSERT INTO ${tableRef(table)} (${columnNames
              .map((column) => dialect.quote(column))
              .join(', ')}) VALUES (${columnNames.map((column) => formatSqlValue(row[column], engine)).join(', ')});`
          )
        }
        nextRowCount(result)
        lines.push('')
      }
      if (engine === 'mysql') lines.push('SET FOREIGN_KEY_CHECKS=1;')
      return { success: true, content: lines.join('\n'), rowCount, truncated, tableCount: tables.length }
    }

    const files: any[] = []
    for (const table of tables) {
      const columns = await loadSessionColumns(session, entry, database, table)
      const columnNames = columns.map((column) => column.name)
      const result: any = await collectRows(session, entry, database, table, maxRows)
      nextRowCount(result)
      const lines = [columnNames.map((column) => formatCsvCell(column)).join(',')]
      for (const row of maskRows(result.rows)) {
        lines.push(columnNames.map((column) => formatCsvCell(row[column])).join(','))
      }
      files.push({ name: table, content: lines.join('\n') })
    }
    return { success: true, files, rowCount, truncated, tableCount: tables.length }
  } catch (error) {
    log.error('导出数据库失败:', error)
    return toErrorResult(error, t('导出数据库失败'))
  } finally {
    session.release()
  }
}
