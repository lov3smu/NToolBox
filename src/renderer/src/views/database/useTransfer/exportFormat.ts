// 导出内容序列化：CSV / JSON / SQL / Markdown / HTML 报告构建与文件名时间戳
import { applyDataMasking } from '@shared/dataMasking'
import { buildDatabaseReportHtml } from '@shared/databaseReport'

export const EXPORT_FORMATS = ['csv', 'json', 'sql', 'markdown', 'html']

export function timestamp() {
  const now = new Date()
  const pad = (value) => String(value).padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(
    now.getMinutes()
  )}${pad(now.getSeconds())}`
}

function escapeCsvCell(value, delimiter = ',') {
  if (value === null || value === undefined) return ''
  const text = String(value)
  return text.includes(delimiter) || /["\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function escapeSqlValue(value) {
  if (value === null || value === undefined) return 'NULL'
  if (typeof value === 'number' || typeof value === 'bigint') return String(value)
  return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`
}

function escapeMarkdownCell(value) {
  if (value === null || value === undefined) return ''
  return String(value).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
}

function quoteIdentifier(name) {
  return `\`${String(name).replace(/`/g, '``')}\``
}

export function buildExportContent(
  tab,
  format,
  maskPresets: any[] = [],
  csvOptions: any = {},
  rowsOverride?: any[],
  reportOptions: any = {}
) {
  const delimiter = csvOptions.delimiter || ','
  const includeHeader = csvOptions.header !== false
  const rawRows = rowsOverride || tab.queryResult?.rows || []

  if (format === 'html') {
    const result = tab.queryResult || {}
    const content = buildDatabaseReportHtml({
      fields: result.fields || [],
      rows: rawRows,
      maskPresets,
      chartType: reportOptions.chartType,
      labelField: reportOptions.labelField,
      valueField: reportOptions.valueField,
      includeTable: reportOptions.includeTable,
      locale: reportOptions.locale,
      generatedAt: reportOptions.generatedAt,
      sqlQuery: result.displaySql || result.sql || '',
      connectionName: tab.connectionName || '',
      database: tab.database || '',
      tableName: tab.tableName || '',
      truncated: Boolean(result.truncated),
      fetchedRows: result.rowCount || result.totalRows || rawRows.length,
      duration: result.duration
    })
    return { content, rowCount: rawRows.length }
  }

  const rows = applyDataMasking(rawRows, maskPresets).rows
  const fields = (tab.queryResult?.fields || []).map((field) => field.name)
  const tableRef = tab.tableName ? quoteIdentifier(tab.tableName) : 'query_result'

  if (format === 'json') {
    return { content: JSON.stringify(rows, null, 2), rowCount: rows.length }
  }

  if (format === 'sql') {
    const lines = rows.map(
      (row) =>
        `INSERT INTO ${tableRef} (${fields.map((field) => quoteIdentifier(field)).join(', ')}) VALUES (${fields
          .map((field) => escapeSqlValue(row[field]))
          .join(', ')});`
    )
    return { content: lines.join('\n'), rowCount: rows.length }
  }

  if (format === 'markdown') {
    const lines = [
      `| ${fields.map((field) => escapeMarkdownCell(field)).join(' | ')} |`,
      `| ${fields.map(() => '---').join(' | ')} |`
    ]
    for (const row of rows) {
      lines.push(`| ${fields.map((field) => escapeMarkdownCell(row[field])).join(' | ')} |`)
    }
    return { content: lines.join('\n'), rowCount: rows.length }
  }

  const lines = includeHeader ? [fields.map((field) => escapeCsvCell(field, delimiter)).join(delimiter)] : []
  for (const row of rows) {
    lines.push(fields.map((field) => escapeCsvCell(row[field], delimiter)).join(delimiter))
  }
  return { content: lines.join('\n'), rowCount: rows.length }
}
