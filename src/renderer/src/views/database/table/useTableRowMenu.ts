import { computed, inject, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { t } from '@/i18n'
import { copyToClipboard } from '@/utils/clipboard'
import { focusFirstMenuItem, handleMenuKeydown } from '@/utils/menuKeyboard'
import { buildSelectionJsonText } from '../resultGrid'
import { formatCellViewerText } from '../cellFormat'

// 表数据行号右键菜单：复制选区（TSV/JSON/INSERT）、删除选中行、导出选中行
export function useTableRowMenu(props) {
  const databaseStore: any = inject('database')
  const {
    copyRowsAsInsert,
    deleteSelectedRows,
    getCellValue,
    isRowDeleted,
    isRowSelected,
    openExportDialog,
    selectTableRow,
    showMessage
  } = databaseStore

  const tableRowMenuRef = ref(null)
  const tableRowMenu = ref({ show: false, x: 0, y: 0 })

  const selectedRows = computed(() =>
    (props.tab.queryResult?.rows || []).filter((row) => isRowSelected(props.tab, row) && !isRowDeleted(props.tab, row))
  )
  const selectedRowCount = computed(() => selectedRows.value.length)
  const selectedColumnCount = computed(() => {
    const order = props.tab.fieldOrder || []
    return order.length || (props.tab.queryResult?.fields || []).length
  })

  function closeTableRowMenu() {
    if (!tableRowMenu.value.show) return
    tableRowMenu.value = { ...tableRowMenu.value, show: false }
  }

  function openTableRowMenu(event, tab, row) {
    if (!isRowSelected(tab, row)) selectTableRow(tab, row)
    if (!selectedRowCount.value) return
    tableRowMenu.value = { show: true, x: event.clientX, y: event.clientY }
    nextTick(() => focusFirstMenuItem(tableRowMenuRef.value))
  }

  function onTableRowMenuKeydown(event) {
    handleMenuKeydown(event, tableRowMenuRef.value, closeTableRowMenu)
  }

  function menuFieldNames() {
    const order = props.tab.fieldOrder || []
    if (order.length) return order
    return (props.tab.queryResult?.fields || []).map((field) => field.name)
  }

  async function copyTableSelection() {
    const rows = selectedRows.value
    const names = menuFieldNames()
    closeTableRowMenu()
    if (!rows.length || !names.length) return false
    const text = rows
      .map((row) =>
        names
          .map((field) => {
            const value = getCellValue(props.tab, row, field)
            return value === null || value === undefined ? '' : formatCellViewerText(value)
          })
          .join('\t')
      )
      .join('\n')
    const copied = await copyToClipboard(text)
    await showMessage(
      copied ? t('已复制 {p0} 行 {p1} 列', { p0: rows.length, p1: names.length }) : t('复制失败'),
      copied ? 'success' : 'error'
    )
    return copied
  }

  async function copyTableSelectionJson() {
    const rows = selectedRows.value
    const names = menuFieldNames()
    closeTableRowMenu()
    if (!rows.length || !names.length) return
    const text = buildSelectionJsonText(rows, names, (row, field) => getCellValue(props.tab, row, field))
    const copied = await copyToClipboard(text)
    await showMessage(
      copied ? t('已复制 {p0} 行 {p1} 列为 JSON', { p0: rows.length, p1: names.length }) : t('复制失败'),
      copied ? 'success' : 'error'
    )
  }

  async function copyTableSelectionInsert() {
    closeTableRowMenu()
    await copyRowsAsInsert(props.tab)
  }

  function deleteTableSelection() {
    closeTableRowMenu()
    deleteSelectedRows(props.tab)
  }

  function exportTableSelection() {
    closeTableRowMenu()
    openExportDialog(props.tab, { scope: 'selection' })
  }

  function onDocumentPointerDown(event) {
    if (!tableRowMenu.value.show) return
    if (tableRowMenuRef.value?.contains(event.target)) return
    closeTableRowMenu()
  }

  function onDocumentKeydown(event) {
    if (event.key !== 'Escape') return
    closeTableRowMenu()
  }

  onMounted(() => {
    window.addEventListener('mousedown', onDocumentPointerDown)
    window.addEventListener('keydown', onDocumentKeydown)
  })

  onUnmounted(() => {
    window.removeEventListener('mousedown', onDocumentPointerDown)
    window.removeEventListener('keydown', onDocumentKeydown)
  })

  return {
    tableRowMenuRef,
    tableRowMenu,
    selectedRowCount,
    selectedColumnCount,
    closeTableRowMenu,
    openTableRowMenu,
    onTableRowMenuKeydown,
    copyTableSelection,
    copyTableSelectionJson,
    copyTableSelectionInsert,
    deleteTableSelection,
    exportTableSelection
  }
}
