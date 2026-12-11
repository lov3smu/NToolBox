import { computed, inject, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { t } from '@/i18n'
import { focusFirstMenuItem, handleMenuKeydown } from '@/utils/menuKeyboard'
import { escapeSqlValue, quoteIdentifier } from '../rowEditing'
import { buildRowJsonText, buildSelectionJsonText, buildSelectionMarkdown } from '../resultGrid'

// 结果单元格右键菜单：复制（单元格/选区/整行/JSON/INSERT）、设为 NULL、恢复原值
export function useResultCellMenu(props, grid, { isEditableResultField }) {
  const databaseStore: any = inject('database')
  const {
    canEditResult,
    clearResultCellEdit,
    deleteResultRow,
    getResultCellValue,
    isResultCellEdited,
    isResultRowDeleted,
    openExportDialog,
    setResultCellNull,
    setResultNewRowNull
  } = databaseStore
  const { displayRows, visibleFields, selection, selectionBounds, isCellSelected, copyGridSelection } = grid
  const { clipboardTextOf, copyWithToast } = grid

  const resultCellMenuRef = ref(null)
  const resultCellMenu = ref({ show: false, x: 0, y: 0, kind: 'row', row: null, rowIndex: -1, field: '' })

  function closeResultCellMenu() {
    if (!resultCellMenu.value.show) return
    resultCellMenu.value = { ...resultCellMenu.value, show: false }
  }

  function openResultCellMenu(event, kind, rowIndex, fieldName) {
    const result = props.tab.queryResult
    if (!result) return
    const row = kind === 'insert' ? result.rowInserts?.[rowIndex] : displayRows.value[rowIndex]
    if (!row) return
    if (kind === 'row' && !isCellSelected(rowIndex, fieldName)) {
      const columnIndex = visibleFields.value.findIndex((field) => field.name === fieldName)
      if (columnIndex >= 0) {
        selection.value = {
          anchorRow: rowIndex,
          anchorColumn: columnIndex,
          focusRow: rowIndex,
          focusColumn: columnIndex
        }
      }
    }
    resultCellMenu.value = { show: true, x: event.clientX, y: event.clientY, kind, row, rowIndex, field: fieldName }
    nextTick(() => focusFirstMenuItem(resultCellMenuRef.value))
  }

  function onResultMenuKeydown(event) {
    handleMenuKeydown(event, resultCellMenuRef.value, closeResultCellMenu)
  }

  // 行号右键：未处于选区时先整行选中，菜单针对选区行操作
  function openResultRowMenu(event, rowIndex) {
    const result = props.tab.queryResult
    if (!result || !displayRows.value[rowIndex]) return
    const bounds = selectionBounds.value
    const inside = bounds && rowIndex >= bounds.minRow && rowIndex <= bounds.maxRow
    if (!inside) {
      const columnCount = visibleFields.value.length
      if (!columnCount) return
      selection.value = { anchorRow: rowIndex, anchorColumn: 0, focusRow: rowIndex, focusColumn: columnCount - 1 }
    }
    resultCellMenu.value = {
      show: true,
      x: event.clientX,
      y: event.clientY,
      kind: 'rows',
      row: displayRows.value[rowIndex],
      rowIndex,
      field: ''
    }
    nextTick(() => focusFirstMenuItem(resultCellMenuRef.value))
  }

  async function copyMenuCell() {
    const menu = resultCellMenu.value
    const text = clipboardTextOf(getResultCellValue(props.tab.queryResult, menu.row, menu.field))
    closeResultCellMenu()
    await copyWithToast(text, t('已复制单元格'))
  }

  async function copyMenuSelection() {
    closeResultCellMenu()
    await copyGridSelection()
  }

  async function copyMenuRow() {
    const menu = resultCellMenu.value
    const result = props.tab.queryResult
    const fields = result?.fields || []
    const text = fields.map((field) => clipboardTextOf(getResultCellValue(result, menu.row, field.name))).join('\t')
    closeResultCellMenu()
    await copyWithToast(text, t('已复制整行'))
  }

  async function copyMenuRowJson() {
    const menu = resultCellMenu.value
    const result = props.tab.queryResult
    closeResultCellMenu()
    if (!result || !menu.row) return
    const fields = (result.fields || []).map((field) => field.name)
    const text = buildRowJsonText(menu.row, fields, (row, field) => getResultCellValue(result, row, field))
    await copyWithToast(text, t('已复制整行为 JSON'))
  }

  async function copyMenuSelectionJson() {
    const bounds = selectionBounds.value
    const result = props.tab.queryResult
    closeResultCellMenu()
    if (!bounds || !result) return
    const fields = visibleFields.value.slice(bounds.minColumn, bounds.maxColumn + 1).map((field) => field.name)
    const rows = displayRows.value.slice(bounds.minRow, bounds.maxRow + 1)
    const text = buildSelectionJsonText(rows, fields, (row, field) => getResultCellValue(result, row, field))
    await copyWithToast(text, t('已复制 {p0} 行 {p1} 列为 JSON', { p0: rows.length, p1: fields.length }))
  }

  async function copyMenuSelectionMarkdown() {
    const bounds = selectionBounds.value
    const result = props.tab.queryResult
    closeResultCellMenu()
    if (!bounds || !result) return
    const fields = visibleFields.value.slice(bounds.minColumn, bounds.maxColumn + 1).map((field) => field.name)
    const rows = displayRows.value.slice(bounds.minRow, bounds.maxRow + 1)
    const text = buildSelectionMarkdown(rows, fields, (row, field) => getResultCellValue(result, row, field))
    await copyWithToast(text, t('已复制 {p0} 行 {p1} 列为 Markdown 表格', { p0: rows.length, p1: fields.length }))
  }

  const menuInsertSql = computed(() => Boolean(props.tab.queryResult?.editSource?.tableName))

  async function copyMenuInsertSql() {
    const menu = resultCellMenu.value
    const result = props.tab.queryResult
    const source = result?.editSource
    closeResultCellMenu()
    if (!source?.tableName) return
    const engine = source.engine || 'mysql'
    const table = quoteIdentifier(source.tableName, engine)
    const tableRef =
      engine === 'mysql' && source.database ? `${quoteIdentifier(source.database, engine)}.${table}` : table
    const fields = result.fields || []
    const columns = fields.map((field) => quoteIdentifier(field.name, engine)).join(', ')
    const values = fields
      .map((field) => escapeSqlValue(getResultCellValue(result, menu.row, field.name), engine))
      .join(', ')
    await copyWithToast(`INSERT INTO ${tableRef} (${columns}) VALUES (${values});`, t('已复制 INSERT 语句'))
  }

  const menuRowsInsertVisible = computed(
    () => resultCellMenu.value.kind === 'rows' && Boolean(props.tab.queryResult?.editSource?.tableName)
  )

  // 选区多行 → 多条 INSERT 语句
  async function copyMenuRowsInsert() {
    const bounds = selectionBounds.value
    const result = props.tab.queryResult
    const source = result?.editSource
    closeResultCellMenu()
    if (!bounds || !source?.tableName || !result) return
    const engine = source.engine || 'mysql'
    const table = quoteIdentifier(source.tableName, engine)
    const tableRef =
      engine === 'mysql' && source.database ? `${quoteIdentifier(source.database, engine)}.${table}` : table
    const fields = result.fields || []
    const columns = fields.map((field) => quoteIdentifier(field.name, engine)).join(', ')
    const rows = displayRows.value.slice(bounds.minRow, bounds.maxRow + 1)
    const lines = rows.map(
      (row) =>
        `INSERT INTO ${tableRef} (${columns}) VALUES (${fields
          .map((field) => escapeSqlValue(getResultCellValue(result, row, field.name), engine))
          .join(', ')});`
    )
    await copyWithToast(lines.join('\n'), t('已复制 {p0} 行 INSERT 语句', { p0: rows.length }))
  }

  const isMenuRowsDeletable = computed(() => {
    const result = props.tab.queryResult
    if (resultCellMenu.value.kind !== 'rows' || !result?.editMode || !canEditResult(result)) return false
    const bounds = selectionBounds.value
    if (!bounds) return false
    for (let rowIndex = bounds.minRow; rowIndex <= bounds.maxRow; rowIndex += 1) {
      const row = displayRows.value[rowIndex]
      if (row && !isResultRowDeleted(result, row)) return true
    }
    return false
  })

  function deleteMenuRows() {
    const bounds = selectionBounds.value
    const result = props.tab.queryResult
    closeResultCellMenu()
    if (!bounds || !result?.editMode || !canEditResult(result)) return
    for (let rowIndex = bounds.minRow; rowIndex <= bounds.maxRow; rowIndex += 1) {
      const row = displayRows.value[rowIndex]
      if (row && !isResultRowDeleted(result, row)) deleteResultRow(result, row)
    }
  }

  function exportFromRowMenu() {
    closeResultCellMenu()
    openExportDialog(props.tab)
  }

  const isMenuCellEditable = computed(() => {
    const menu = resultCellMenu.value
    const result = props.tab.queryResult
    if (menu.kind !== 'row' || !result?.editMode || !canEditResult(result) || !menu.row) return false
    if (isResultRowDeleted(result, menu.row)) return false
    return isEditableResultField(result, menu.field)
  })

  const isMenuCellEdited = computed(() => {
    const menu = resultCellMenu.value
    if (menu.kind !== 'row' || !menu.row) return false
    return isResultCellEdited(props.tab.queryResult, menu.row, menu.field)
  })

  function applyMenuSetNull() {
    const menu = resultCellMenu.value
    const result = props.tab.queryResult
    closeResultCellMenu()
    if (!result || !menu.row) return
    if (menu.kind === 'insert') setResultNewRowNull(result, menu.rowIndex, menu.field)
    else setResultCellNull(result, menu.row, menu.field)
  }

  function applyMenuClearEdit() {
    const menu = resultCellMenu.value
    closeResultCellMenu()
    clearResultCellEdit(props.tab.queryResult, menu.row, menu.field)
  }

  function onDocumentPointerDown(event) {
    if (!resultCellMenu.value.show) return
    if (resultCellMenuRef.value?.contains(event.target)) return
    closeResultCellMenu()
  }

  function onDocumentKeydown(event) {
    if (event.key !== 'Escape') return
    closeResultCellMenu()
    selection.value = null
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
    resultCellMenuRef,
    resultCellMenu,
    closeResultCellMenu,
    openResultCellMenu,
    openResultRowMenu,
    onResultMenuKeydown,
    copyMenuCell,
    copyMenuSelection,
    copyMenuRow,
    copyMenuRowJson,
    copyMenuSelectionJson,
    copyMenuSelectionMarkdown,
    menuInsertSql,
    copyMenuInsertSql,
    menuRowsInsertVisible,
    copyMenuRowsInsert,
    isMenuRowsDeletable,
    deleteMenuRows,
    exportFromRowMenu,
    isMenuCellEditable,
    isMenuCellEdited,
    applyMenuSetNull,
    applyMenuClearEdit
  }
}
