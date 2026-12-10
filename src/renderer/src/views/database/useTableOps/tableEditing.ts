import { t } from '@/i18n'
import { dbGetTableCellValue } from '@/ipc'
import { coerceValue, isSameValue } from '../rowEditing'

export function createTableEditing({ api, ensureTableState }) {
  const rowKeyCache = new WeakMap()

  function hasPendingChanges(tab) {
    ensureTableState(tab)
    return Object.keys(tab.rowEdits).length > 0 || Object.keys(tab.rowDeletes).length > 0 || tab.rowInserts.length > 0
  }

  function getPendingCounts(tab) {
    ensureTableState(tab)
    return {
      updated: Object.values(tab.rowEdits as Record<string, any>).filter(
        (entry: any) => Object.keys(entry.values || {}).length > 0
      ).length,
      deleted: Object.keys(tab.rowDeletes).length,
      inserted: tab.rowInserts.length
    }
  }

  function canEditTable(tab) {
    return !tab.isView && Array.isArray(tab.primaryKeys) && tab.primaryKeys.length > 0
  }

  async function confirmDiscardPending(tab) {
    if (!hasPendingChanges(tab)) return true
    return Boolean(await api.showConfirm(t('此操作会丢弃未保存的修改，是否继续？')))
  }

  function rowKey(tab, row) {
    const primaryKeys = tab.primaryKeys || []
    if (!primaryKeys.length || !row || typeof row !== 'object') return null
    if (rowKeyCache.has(row)) return rowKeyCache.get(row)
    const key = JSON.stringify(primaryKeys.map((key) => (row[key] === undefined ? null : row[key])))
    rowKeyCache.set(row, key)
    return key
  }

  function keysForRow(tab, row) {
    const keys: any = {}
    for (const key of tab.primaryKeys || []) {
      keys[key] = row[key] === undefined ? null : row[key]
    }
    return keys
  }

  function isRowDeleted(tab, row) {
    const key = rowKey(tab, row)
    return Boolean(key && tab.rowDeletes[key])
  }

  function isRowUpdated(tab, row) {
    const key = rowKey(tab, row)
    return Boolean(key && tab.rowEdits[key])
  }

  function isRowSelected(tab, row) {
    const key = rowKey(tab, row)
    return Boolean(key && tab.selectedRows[key])
  }

  function getCellValue(tab, row, field) {
    const key = rowKey(tab, row)
    const edit = key ? tab.rowEdits[key] : null
    if (edit && Object.prototype.hasOwnProperty.call(edit.values, field)) {
      return edit.values[field]
    }
    return row[field]
  }

  function fetchTableCellValue(tab, row, field) {
    return dbGetTableCellValue(tab.connectionName, tab.database, tab.tableName, field, keysForRow(tab, row))
  }

  function isLazyCell(tab, field) {
    return (tab.queryResult?.lazyColumns || []).includes(field)
  }

  async function resolveLazyRowValues(tab, rows) {
    const lazyColumns = tab.queryResult?.lazyColumns || []
    if (!lazyColumns.length) return rows
    const resolved: any[] = []
    for (const row of rows) {
      const copy = { ...row }
      for (const field of lazyColumns) {
        if (copy[field] === null || copy[field] === undefined) continue
        const result = await fetchTableCellValue(tab, row, field)
        if (result?.success) copy[field] = result.value
      }
      resolved.push(copy)
    }
    return resolved
  }

  function updateCell(tab, row, field, raw) {
    ensureTableState(tab)
    const key = rowKey(tab, row)
    if (!key) return

    const column = tab.columns.find((item) => item.name === field)
    const value = coerceValue(column, raw)
    const entry = tab.rowEdits[key] || { keys: keysForRow(tab, row), values: {} }

    if (isSameValue(value, row[field])) {
      delete entry.values[field]
    } else {
      entry.values[field] = value
    }

    if (Object.keys(entry.values).length > 0) {
      tab.rowEdits[key] = entry
    } else {
      delete tab.rowEdits[key]
    }
  }

  // 行号点击选行：普通点击选中单行，Shift 按锚点连选区间，Ctrl 切换单行
  function selectTableRow(tab, row, { shift = false, toggle = false } = {}) {
    ensureTableState(tab)
    const key = rowKey(tab, row)
    if (!key || isRowDeleted(tab, row)) return
    const rows = tab.queryResult?.rows || []
    if (shift && tab.rowSelectionAnchor) {
      const anchorIndex = rows.findIndex((item) => rowKey(tab, item) === tab.rowSelectionAnchor)
      const targetIndex = rows.indexOf(row)
      if (anchorIndex >= 0 && targetIndex >= 0) {
        const next: any = {}
        const start = Math.min(anchorIndex, targetIndex)
        const end = Math.max(anchorIndex, targetIndex)
        for (let index = start; index <= end; index += 1) {
          const current = rows[index]
          if (isRowDeleted(tab, current)) continue
          const currentKey = rowKey(tab, current)
          if (currentKey) next[currentKey] = keysForRow(tab, current)
        }
        tab.selectedRows = next
        return
      }
    }
    tab.rowSelectionAnchor = key
    if (toggle) {
      if (tab.selectedRows[key]) delete tab.selectedRows[key]
      else tab.selectedRows[key] = keysForRow(tab, row)
      return
    }
    tab.selectedRows = { [key]: keysForRow(tab, row) }
  }

  function deleteSelectedRows(tab) {
    ensureTableState(tab)
    const selected = Object.entries(tab.selectedRows)
    if (!selected.length) {
      api.showMessage(t('请先选择要删除的行'), 'warning')
      return
    }
    for (const [key, keys] of selected) {
      tab.rowDeletes[key] = keys
      delete tab.selectedRows[key]
    }
  }

  function deleteRow(tab, row) {
    ensureTableState(tab)
    const key = rowKey(tab, row)
    if (!key) return
    tab.rowDeletes[key] = keysForRow(tab, row)
    delete tab.selectedRows[key]
  }

  function restoreDeletedRow(tab, row) {
    const key = rowKey(tab, row)
    if (key) delete tab.rowDeletes[key]
  }

  async function discardTableChanges(tab) {
    ensureTableState(tab)
    if (!hasPendingChanges(tab)) return
    if (!(await api.showConfirm(t('确定撤销所有未提交的修改吗？')))) return
    tab.rowEdits = {}
    tab.rowDeletes = {}
    tab.rowInserts = []
    tab.selectedRows = {}
  }

  function addRow(tab) {
    ensureTableState(tab)
    if (!canEditTable(tab)) {
      api.showMessage(t('视图或没有主键的表不支持直接编辑'), 'warning')
      return
    }
    const values: any = {}
    for (const column of tab.columns) {
      if (!column.autoIncrement) values[column.name] = ''
    }
    tab.rowInserts.push({ values })
  }

  function setNewRowValue(tab, index, field, raw) {
    const draft = tab.rowInserts[index]
    if (!draft) return
    const column = tab.columns.find((item) => item.name === field)
    draft.values[field] = coerceValue(column, raw) ?? ''
  }

  function removeNewRow(tab, index) {
    tab.rowInserts.splice(index, 1)
  }

  async function duplicateRow(tab, row) {
    ensureTableState(tab)
    if (!canEditTable(tab)) {
      api.showMessage(t('视图或没有主键的表不支持直接编辑'), 'warning')
      return
    }
    const [source] = await resolveLazyRowValues(tab, [row])
    const values: any = {}
    for (const column of tab.columns) {
      if (column.autoIncrement) continue
      values[column.name] = source[column.name] ?? ''
    }
    tab.rowInserts.push({ values })
    api.showMessage(t('已复制为新行，请修改后提交'), 'success')
  }

  return {
    hasPendingChanges,
    getPendingCounts,
    canEditTable,
    confirmDiscardPending,
    rowKey,
    keysForRow,
    isRowDeleted,
    isRowUpdated,
    isRowSelected,
    getCellValue,
    fetchTableCellValue,
    isLazyCell,
    resolveLazyRowValues,
    updateCell,
    selectTableRow,
    deleteSelectedRows,
    deleteRow,
    restoreDeletedRow,
    discardTableChanges,
    addRow,
    setNewRowValue,
    removeNewRow,
    duplicateRow
  }
}
