import { t } from '@/i18n'
import { copyToClipboard } from '@/utils/clipboard'
import { quoteIdentifier, escapeSqlValue } from '../rowEditing'

export function createTableRowSql({
  api,
  ensureTableState,
  engineForConnection,
  getCellValue,
  isRowSelected,
  isRowDeleted,
  resolveLazyRowValues
}) {
  function buildInsertSqlForRows(tab, rows) {
    if (!rows?.length) return ''
    const engine = engineForConnection(tab.connectionName)
    const tableRef =
      engine === 'mysql' && tab.database
        ? `${quoteIdentifier(tab.database, engine)}.${quoteIdentifier(tab.tableName, engine)}`
        : quoteIdentifier(tab.tableName, engine)
    const fields = tab.fieldOrder?.length ? tab.fieldOrder : (tab.queryResult?.fields || []).map((field) => field.name)
    if (!fields.length) return ''

    return rows
      .map((row) => {
        const values = fields.map((field) => escapeSqlValue(getCellValue(tab, row, field), engine))
        return `INSERT INTO ${tableRef} (${fields
          .map((field) => quoteIdentifier(field, engine))
          .join(', ')}) VALUES (${values.join(', ')});`
      })
      .join('\n')
  }

  async function copyRowsAsInsert(tab) {
    ensureTableState(tab)
    const rows = (tab.queryResult?.rows || []).filter((row) => isRowSelected(tab, row) && !isRowDeleted(tab, row))
    if (!rows.length) {
      await api.showMessage(t('请先勾选要复制的行'), 'warning')
      return
    }
    const sql = buildInsertSqlForRows(tab, await resolveLazyRowValues(tab, rows))
    if (!sql) return
    const copied = await copyToClipboard(sql)
    await api.showMessage(
      copied ? t('已复制 {p0} 行 INSERT 语句', { p0: rows.length }) : t('复制失败'),
      copied ? 'success' : 'error'
    )
  }

  async function copyRowAsInsert(tab, row) {
    const [resolved] = await resolveLazyRowValues(tab, [row])
    const sql = buildInsertSqlForRows(tab, [resolved])
    if (!sql) return
    const copied = await copyToClipboard(sql)
    await api.showMessage(copied ? t('已复制该行 INSERT 语句') : t('复制失败'), copied ? 'success' : 'error')
  }

  return {
    buildInsertSqlForRows,
    copyRowsAsInsert,
    copyRowAsInsert
  }
}
