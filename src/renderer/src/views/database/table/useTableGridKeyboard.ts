import { inject, ref, watch } from 'vue'
import { t } from '@/i18n'
import { copyToClipboard } from '@/utils/clipboard'

// 表数据网格键盘导航：焦点单元格、方向键翻页、复制与回车进入编辑
export function useTableGridKeyboard(
  props,
  { fields, rows, displayRows, beginCellEdit, isEditingCell, showCellViewer }
) {
  const databaseStore: any = inject('database')
  const { showMessage } = databaseStore

  const GRID_PAGE_ROWS = 20
  const tableScrollRef = ref(null)
  let keyboardCellEl = null
  let keyboardPosition = null

  function tableCellElement(rowIndex, columnIndex) {
    const row = tableScrollRef.value?.querySelector(`tbody tr[data-row-index="${rowIndex}"]`)
    return row?.querySelectorAll('td[data-field]')[columnIndex] || null
  }

  function focusTableGridCell(rowIndex, columnIndex) {
    const rowCount = displayRows.value.length
    const columnCount = fields.value.length
    if (!rowCount || !columnCount) return
    const nextRow = Math.min(Math.max(rowIndex, 0), rowCount - 1)
    const nextColumn = Math.min(Math.max(columnIndex, 0), columnCount - 1)
    keyboardPosition = { rowIndex: nextRow, columnIndex: nextColumn }
    keyboardCellEl?.classList.remove('cell-keyboard-focus')
    const cell = tableCellElement(nextRow, nextColumn)
    if (!cell) return
    keyboardCellEl = cell
    cell.classList.add('cell-keyboard-focus')
    cell.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  function clearTableGridFocus() {
    keyboardCellEl?.classList.remove('cell-keyboard-focus')
    keyboardCellEl = null
    keyboardPosition = null
  }

  function onTableGridFocus() {
    if (!keyboardPosition) focusTableGridCell(0, 0)
  }

  watch(
    () => [props.tab.id, rows.value.length, fields.value.length],
    () => clearTableGridFocus()
  )

  async function copyTableGridCell() {
    const position = keyboardPosition
    const rowView = position && displayRows.value[position.rowIndex]
    const cell = rowView?.cells[position.columnIndex]
    if (!cell) return
    const copied = await copyToClipboard(cell.text)
    showMessage(copied ? t('已复制单元格') : t('复制失败'), copied ? 'success' : 'error')
  }

  async function onTableGridKeydown(event) {
    if (event.target !== event.currentTarget) return
    if (!displayRows.value.length || !fields.value.length) return
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c') {
      if (!keyboardPosition) return
      event.preventDefault()
      await copyTableGridCell()
      return
    }
    const current = keyboardPosition || { rowIndex: 0, columnIndex: 0 }
    let handled = true
    switch (event.key) {
      case 'ArrowUp':
        focusTableGridCell(current.rowIndex - 1, current.columnIndex)
        break
      case 'ArrowDown':
        focusTableGridCell(current.rowIndex + 1, current.columnIndex)
        break
      case 'ArrowLeft':
        focusTableGridCell(current.rowIndex, current.columnIndex - 1)
        break
      case 'ArrowRight':
        focusTableGridCell(current.rowIndex, current.columnIndex + 1)
        break
      case 'Home':
        focusTableGridCell(event.ctrlKey || event.metaKey ? 0 : current.rowIndex, 0)
        break
      case 'End':
        focusTableGridCell(
          event.ctrlKey || event.metaKey ? displayRows.value.length - 1 : current.rowIndex,
          fields.value.length - 1
        )
        break
      case 'PageUp':
        focusTableGridCell(current.rowIndex - GRID_PAGE_ROWS, current.columnIndex)
        break
      case 'PageDown':
        focusTableGridCell(current.rowIndex + GRID_PAGE_ROWS, current.columnIndex)
        break
      case 'Enter': {
        const rowView = displayRows.value[current.rowIndex]
        const fieldName = fields.value[current.columnIndex]
        if (!rowView || !fieldName) {
          handled = false
          break
        }
        await beginCellEdit(props.tab, rowView.row, fieldName)
        if (!isEditingCell(props.tab, rowView.row, fieldName)) {
          showCellViewer(props.tab, rowView.row, fieldName)
        }
        break
      }
      case 'Escape':
        clearTableGridFocus()
        break
      default:
        handled = false
    }
    if (handled) event.preventDefault()
  }

  return {
    tableScrollRef,
    onTableGridFocus,
    onTableGridKeydown
  }
}
