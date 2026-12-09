import { computed, inject, nextTick, ref } from 'vue'
import { formatCellInput, isBinaryColumn } from '../cellFormat'

// 表标签页单元格编辑与待提交变更：编辑态、可编辑列判断、行操作与提交入口
export function useTableEditing(props, { columnMeta }) {
  const databaseStore: any = inject('database')
  const {
    addRow,
    canEditTable,
    copyRowAsInsert,
    deleteRow,
    deleteSelectedRows,
    discardTableChanges,
    duplicateRow,
    fetchTableCellValue,
    getCellValue,
    getPendingCounts,
    hasPendingChanges,
    isAllSelected,
    isLazyCell,
    isRowDeleted,
    openCellViewer,
    previewChanges,
    removeNewRow,
    restoreDeletedRow,
    rowKey,
    saveTableChanges,
    setNewRowValue,
    showMessage,
    toggleAllRows,
    toggleRowSelection,
    updateCell
  } = databaseStore

  const editingCell = ref(null)
  const cellEditorEl = ref(null)

  function notifyInvalidCell(message) {
    showMessage(message, 'warning')
  }

  const pendingCounts = computed(() => getPendingCounts(props.tab))

  function isEditingRow(rowView) {
    const current = editingCell.value
    return Boolean(current && current.tabId === props.tab.id && current.key === rowView.key)
  }

  function isEditableColumn(fieldName) {
    const meta = columnMeta(fieldName)
    if (!meta) return true
    if (/GENERATED/i.test(String(meta.extra || ''))) return false
    return !isBinaryColumn(meta.dataType || meta.columnType)
  }

  function cellInputValue(tab, row, fieldName) {
    return formatCellInput(getCellValue(tab, row, fieldName))
  }

  function isEditingCell(tab, row, fieldName) {
    const current = editingCell.value
    if (!current || current.tabId !== tab.id || current.field !== fieldName) return false
    return current.key === rowKey(tab, row)
  }

  function setCellEditorRef(el) {
    cellEditorEl.value = el
  }

  async function beginCellEdit(tab, row, fieldName) {
    if (!canEditTable(tab) || !isEditableColumn(fieldName) || isRowDeleted(tab, row)) return
    const key = rowKey(tab, row)
    if (!key) return
    editingCell.value = { tabId: tab.id, key, field: fieldName }
    await nextTick()
    cellEditorEl.value?.focus()
  }

  function endCellEdit() {
    editingCell.value = null
  }

  function cancelCellEdit() {
    editingCell.value = null
  }

  function showCellViewer(tab, row, fieldName) {
    if (canEditTable(tab) && isEditableColumn(fieldName) && !isRowDeleted(tab, row)) return
    const meta = columnMeta(fieldName)
    const columnType = meta?.columnType || meta?.dataType || ''
    if (isLazyCell(tab, fieldName)) {
      const length = Number(getCellValue(tab, row, fieldName))
      openCellViewer(fieldName, columnType, null, {
        byteLength: Number.isFinite(length) ? length : 0,
        load: () => fetchTableCellValue(tab, row, fieldName)
      })
      return
    }
    openCellViewer(fieldName, columnType, getCellValue(tab, row, fieldName))
  }

  return {
    addRow,
    canEditTable,
    copyRowAsInsert,
    deleteRow,
    deleteSelectedRows,
    discardTableChanges,
    duplicateRow,
    getCellValue,
    hasPendingChanges,
    isAllSelected,
    previewChanges,
    removeNewRow,
    restoreDeletedRow,
    saveTableChanges,
    setNewRowValue,
    toggleAllRows,
    toggleRowSelection,
    updateCell,
    pendingCounts,
    isEditingRow,
    isEditingCell,
    setCellEditorRef,
    beginCellEdit,
    endCellEdit,
    cancelCellEdit,
    cellInputValue,
    notifyInvalidCell,
    isEditableColumn,
    showCellViewer
  }
}
