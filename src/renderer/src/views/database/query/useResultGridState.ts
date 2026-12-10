import { computed, inject, nextTick, onUnmounted, ref, watch } from 'vue'
import { t } from '@/i18n'
import { copyToClipboard } from '@/utils/clipboard'
import { prefillCellEditor } from '../cellEditing'
import { formatCellViewerText } from '../cellFormat'
import { computeSelectionStats, findSearchMatches, rowNumberBase } from '../resultGrid'

// 结果网格状态：搜索/排序/隐藏列、选区与键盘导航、分页与渲染窗口
export function useResultGridState(props, { isEditableResultField, isResultRowDeleted, onResultCellDblclick }) {
  const databaseStore: any = inject('database')
  const {
    autoLimit,
    firstPage,
    formatCellValue,
    getResultCellValue,
    jumpToPage,
    lastPage,
    limitCount,
    limitSettingsDialog,
    nextPage,
    prevPage,
    showMessage,
    toggleLimitSettingsDialog
  } = databaseStore

  const sortState = ref<any[]>([])
  const resultSearch = ref('')
  const searchTerm = ref('')
  const searchFilterActive = ref(false)
  const hiddenColumns = ref(new Set())
  const activeMatchIndex = ref(0)
  const selection = ref(null)
  const renderLimit = ref(500)
  const tableScrollRef = ref(null)
  let searchTimer = null

  watch(resultSearch, (value) => {
    if (searchTimer) clearTimeout(searchTimer)
    const term = value.trim().toLowerCase()
    if (!term) {
      searchTerm.value = ''
      searchFilterActive.value = false
      activeMatchIndex.value = 0
      return
    }
    searchTimer = setTimeout(() => {
      searchTerm.value = term
    }, 180)
  })

  const visibleFields = computed(() => {
    const fields = props.tab.queryResult?.fields || []
    if (!hiddenColumns.value.size) return fields
    return fields.filter((field) => !hiddenColumns.value.has(field.name))
  })

  const sortedRows = computed(() => {
    const rows = props.tab.queryResult?.rows || []
    const sorts = sortState.value
    if (!sorts.length) return rows
    return [...rows].sort((left, right) => {
      for (const sort of sorts) {
        const result = compareCellValues(left[sort.field], right[sort.field])
        if (result !== 0) return sort.direction === 'desc' ? -result : result
      }
      return 0
    })
  })

  const searchMatches = computed(() => {
    const result = props.tab.queryResult
    if (!searchTerm.value || !result) return null
    return findSearchMatches(
      sortedRows.value,
      visibleFields.value.map((field) => field.name),
      searchTerm.value,
      (row, field) => formatCellValue(getResultCellValue(result, row, field))
    )
  })

  const displayRows = computed(() => {
    const matches = searchMatches.value
    if (!searchFilterActive.value || !matches) return sortedRows.value
    return sortedRows.value.filter((row) => matches.matchedRows.has(row))
  })

  const renderedRows = computed(() => displayRows.value.slice(0, renderLimit.value))

  const pageSize = computed(() => Math.max(1, Number(limitCount.value) || 100))
  const rowNumberOffset = computed(() => rowNumberBase(props.tab.queryResult?.currentPage, pageSize.value))
  const sortedRowIndexMap = computed(() => {
    const map = new Map()
    sortedRows.value.forEach((row, index) => map.set(row, index))
    return map
  })

  function rowNumberOf(row) {
    return rowNumberOffset.value + (sortedRowIndexMap.value.get(row) ?? 0) + 1
  }

  function toggleSearchFilter() {
    searchFilterActive.value = !searchFilterActive.value
    activeMatchIndex.value = 0
    selection.value = null
  }

  function renderMore() {
    renderLimit.value += 500
  }

  function compareCellValues(left, right) {
    const leftEmpty = left === null || left === undefined || left === ''
    const rightEmpty = right === null || right === undefined || right === ''
    if (leftEmpty || rightEmpty) return leftEmpty === rightEmpty ? 0 : leftEmpty ? 1 : -1
    const leftText = String(left).trim()
    const rightText = String(right).trim()
    const leftNumber = Number(leftText)
    const rightNumber = Number(rightText)
    if (leftText !== '' && rightText !== '' && !Number.isNaN(leftNumber) && !Number.isNaN(rightNumber)) {
      return leftNumber - rightNumber
    }
    return leftText.localeCompare(rightText, undefined, { numeric: true, sensitivity: 'base' })
  }

  function sortOrder(fieldName) {
    const index = sortState.value.findIndex((item) => item.field === fieldName)
    return index >= 0 ? index + 1 : 0
  }

  function sortClasses(fieldName) {
    const sort = sortState.value.find((item) => item.field === fieldName)
    if (!sort) return ''
    return ['has-sort', sort.direction === 'desc' ? 'sort-desc' : 'sort-asc']
  }

  function toggleResultSort(fieldName, event) {
    const index = sortState.value.findIndex((item) => item.field === fieldName)
    const current = index >= 0 ? sortState.value[index] : null
    if (event?.shiftKey) {
      if (!current) {
        sortState.value = [...sortState.value, { field: fieldName, direction: 'asc' }]
      } else if (current.direction === 'asc') {
        sortState.value = sortState.value.map((item) =>
          item.field === fieldName ? { ...item, direction: 'desc' } : item
        )
      } else {
        sortState.value = sortState.value.filter((item) => item.field !== fieldName)
      }
    } else if (!current) {
      sortState.value = [{ field: fieldName, direction: 'asc' }]
    } else if (current.direction === 'asc') {
      sortState.value = [{ field: fieldName, direction: 'desc' }]
    } else {
      sortState.value = []
    }
    selection.value = null
  }

  function sortIconName(fieldName) {
    const sort = sortState.value.find((item) => item.field === fieldName)
    if (!sort) return 'chevrons-up-down'
    return sort.direction === 'desc' ? 'sort-descending' : 'sort-ascending'
  }

  function setResultSort(fieldName, direction) {
    sortState.value = [{ field: fieldName, direction }]
  }

  function clearResultSort(fieldName) {
    sortState.value = sortState.value.filter((item) => item.field !== fieldName)
  }

  function isFullColumnSelection(bounds, columnIndex) {
    return (
      bounds &&
      bounds.minColumn === columnIndex &&
      bounds.maxColumn === columnIndex &&
      bounds.minRow === 0 &&
      bounds.maxRow === renderedRows.value.length - 1
    )
  }

  // 点击表头选中整列（再次点击取消），与单元格选区共用同一份 selection 状态
  function selectResultColumn(fieldName) {
    const columnIndex = visibleFields.value.findIndex((field) => field.name === fieldName)
    if (columnIndex < 0) return
    tableScrollRef.value?.focus({ preventScroll: true })
    if (isFullColumnSelection(selectionBounds.value, columnIndex)) {
      selection.value = null
      return
    }
    const rowCount = renderedRows.value.length
    if (!rowCount) return
    selection.value = {
      anchorRow: 0,
      anchorColumn: columnIndex,
      focusRow: rowCount - 1,
      focusColumn: columnIndex
    }
  }

  // 行号点击选行：普通点击整行选中，Shift 自锚点连选，Ctrl/⌘ 再次点击取消整行
  function onResultRowNumberClick(rowIndex, event) {
    tableScrollRef.value?.focus({ preventScroll: true })
    const columnCount = visibleFields.value.length
    if (!columnCount || !displayRows.value[rowIndex]) return
    const fullRow = { anchorRow: rowIndex, anchorColumn: 0, focusRow: rowIndex, focusColumn: columnCount - 1 }
    const current = selection.value
    if (event?.shiftKey && current) {
      selection.value = {
        anchorRow: current.anchorRow,
        anchorColumn: 0,
        focusRow: rowIndex,
        focusColumn: columnCount - 1
      }
      return
    }
    if ((event?.ctrlKey || event?.metaKey) && selectionBounds.value) {
      const bounds = selectionBounds.value
      const sameRow = bounds.minRow === rowIndex && bounds.maxRow === rowIndex
      selection.value = sameRow ? null : fullRow
      return
    }
    selection.value = fullRow
  }

  function isColumnSelected(fieldName) {
    const bounds = selectionBounds.value
    if (!bounds) return false
    const columnIndex = visibleFields.value.findIndex((field) => field.name === fieldName)
    return columnIndex >= 0 && Boolean(isFullColumnSelection(bounds, columnIndex))
  }

  const searchMatchList = computed(() => searchMatches.value?.list || [])
  const searchMatchLabel = computed(() => {
    const list = searchMatchList.value
    if (!list.length) return '0/0'
    const index = Math.min(activeMatchIndex.value, list.length - 1)
    return `${index + 1}/${list.length}${searchMatches.value?.truncated ? '+' : ''}`
  })

  function isSearchHit(row, fieldName) {
    return Boolean(searchMatches.value?.hitFields.get(row)?.has(fieldName))
  }

  function isSearchActive(row, fieldName) {
    const target = searchMatchList.value[activeMatchIndex.value]
    return Boolean(target) && target.row === row && target.field === fieldName
  }

  async function jumpToMatch(step) {
    const list = searchMatchList.value
    if (!list.length) return
    activeMatchIndex.value = (((activeMatchIndex.value + step) % list.length) + list.length) % list.length
    const target = list[activeMatchIndex.value]
    const displayIndex = displayRows.value.indexOf(target.row)
    if (displayIndex < 0) return
    if (displayIndex >= renderLimit.value) {
      renderLimit.value = Math.min(displayRows.value.length, displayIndex + 200)
    }
    await nextTick()
    tableScrollRef.value?.querySelector('[data-search-active="true"]')?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest'
    })
  }

  watch(searchTerm, () => {
    activeMatchIndex.value = 0
    selection.value = null
  })

  const selectionBounds = computed(() => {
    const current = selection.value
    if (!current) return null
    return {
      minRow: Math.min(current.anchorRow, current.focusRow),
      maxRow: Math.max(current.anchorRow, current.focusRow),
      minColumn: Math.min(current.anchorColumn, current.focusColumn),
      maxColumn: Math.max(current.anchorColumn, current.focusColumn)
    }
  })

  const selectionRowCount = computed(() => {
    const bounds = selectionBounds.value
    return bounds ? bounds.maxRow - bounds.minRow + 1 : 0
  })

  const selectionColumnCount = computed(() => {
    const bounds = selectionBounds.value
    return bounds ? bounds.maxColumn - bounds.minColumn + 1 : 0
  })

  const selectionCellCount = computed(() => selectionRowCount.value * selectionColumnCount.value)

  const selectionStats = computed(() => {
    const result = props.tab.queryResult
    const bounds = selectionBounds.value
    if (!result || !bounds) return null
    return computeSelectionStats(
      displayRows.value,
      visibleFields.value.map((field) => field.name),
      bounds,
      (row, field) => getResultCellValue(result, row, field)
    )
  })

  function isCellSelected(rowIndex, fieldName) {
    const bounds = selectionBounds.value
    if (!bounds) return false
    const columnIndex = visibleFields.value.findIndex((field) => field.name === fieldName)
    if (columnIndex < 0) return false
    return (
      rowIndex >= bounds.minRow &&
      rowIndex <= bounds.maxRow &&
      columnIndex >= bounds.minColumn &&
      columnIndex <= bounds.maxColumn
    )
  }

  // 行号点选产生整行选区：用于整行背景高亮
  function isRowFullySelected(rowIndex) {
    const bounds = selectionBounds.value
    if (!bounds || !visibleFields.value.length) return false
    return (
      rowIndex >= bounds.minRow &&
      rowIndex <= bounds.maxRow &&
      bounds.minColumn === 0 &&
      bounds.maxColumn === visibleFields.value.length - 1
    )
  }

  function onResultCellClick(rowIndex, fieldName, event) {
    if (event.target.closest?.('input, button, select, textarea, a')) return
    tableScrollRef.value?.focus({ preventScroll: true })
    const columnIndex = visibleFields.value.findIndex((field) => field.name === fieldName)
    if (columnIndex < 0) return
    const current = selection.value
    if (event.shiftKey && current) {
      selection.value = { ...current, focusRow: rowIndex, focusColumn: columnIndex }
      return
    }
    selection.value = { anchorRow: rowIndex, anchorColumn: columnIndex, focusRow: rowIndex, focusColumn: columnIndex }
  }

  const GRID_PAGE_ROWS = 20

  function focusGridCell(rowIndex, columnIndex, extend = false) {
    const rowCount = renderedRows.value.length
    const columnCount = visibleFields.value.length
    if (!rowCount || !columnCount) return
    const nextRow = Math.min(Math.max(rowIndex, 0), rowCount - 1)
    const nextColumn = Math.min(Math.max(columnIndex, 0), columnCount - 1)
    const current = selection.value
    if (extend && current) {
      selection.value = { ...current, focusRow: nextRow, focusColumn: nextColumn }
    } else {
      selection.value = {
        anchorRow: nextRow,
        anchorColumn: nextColumn,
        focusRow: nextRow,
        focusColumn: nextColumn
      }
    }
    nextTick(() => {
      const rowEl = tableScrollRef.value?.querySelector(`tbody tr[data-row-index="${nextRow}"]`)
      rowEl?.querySelectorAll('td[data-field]')[nextColumn]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    })
  }

  async function copyGridSelection() {
    const bounds = selectionBounds.value
    const result = props.tab.queryResult
    if (!bounds || !result) return
    const fields = visibleFields.value.slice(bounds.minColumn, bounds.maxColumn + 1)
    const lines: any[] = []
    for (let rowIndex = bounds.minRow; rowIndex <= bounds.maxRow; rowIndex += 1) {
      const row = displayRows.value[rowIndex]
      if (!row) continue
      lines.push(fields.map((field) => clipboardTextOf(getResultCellValue(result, row, field.name))).join('\t'))
    }
    await copyWithToast(
      lines.join('\n'),
      t('已复制 {p0} 行 {p1} 列', { p0: bounds.maxRow - bounds.minRow + 1, p1: fields.length })
    )
  }

  // 选中整列/单元格后直接键入：在目标格进入编辑并带入首个字符（仅编辑模式）
  function startResultTypingEdit(char) {
    const result = props.tab.queryResult
    const current = selection.value
    if (!result?.editMode || !current) return false
    const bounds = selectionBounds.value
    const fullColumn =
      bounds &&
      bounds.minColumn === bounds.maxColumn &&
      bounds.minRow === 0 &&
      bounds.maxRow === renderedRows.value.length - 1
    const rowIndex = fullColumn ? current.anchorRow : current.focusRow
    const columnIndex = fullColumn ? current.anchorColumn : current.focusColumn
    const row = displayRows.value[rowIndex]
    const field = visibleFields.value[columnIndex]
    if (!row || !field) return false
    if (!isEditableResultField(result, field.name) || isResultRowDeleted(result, row)) return false
    const cellEl = tableScrollRef.value
      ?.querySelector(`tbody tr[data-row-index="${rowIndex}"]`)
      ?.querySelectorAll('td[data-field]')[columnIndex]
    if (!cellEl?.querySelector('input.cell-editor')) return false
    prefillCellEditor(cellEl, char)
    return true
  }

  function onResultGridKeydown(event) {
    if (!renderedRows.value.length || !visibleFields.value.length) return
    const target = event.target
    if (target.closest?.('input, textarea, select, button, a, [contenteditable="true"]')) return
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c') {
      if (!selection.value) return
      event.preventDefault()
      copyGridSelection()
      return
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault()
      selection.value = {
        anchorRow: 0,
        anchorColumn: 0,
        focusRow: renderedRows.value.length - 1,
        focusColumn: visibleFields.value.length - 1
      }
      return
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && !event.isComposing) {
      if (startResultTypingEdit(event.key)) event.preventDefault()
      return
    }
    const current = selection.value || { anchorRow: 0, anchorColumn: 0, focusRow: 0, focusColumn: 0 }
    let handled = true
    switch (event.key) {
      case 'Enter': {
        const row = displayRows.value[current.focusRow]
        const field = visibleFields.value[current.focusColumn]
        const result = props.tab.queryResult
        if (!row || !field || !result) {
          handled = false
          break
        }
        if (result.editMode && isEditableResultField(result, field.name) && !isResultRowDeleted(result, row)) {
          const cell = tableScrollRef.value
            ?.querySelector(`tbody tr[data-row-index="${current.focusRow}"]`)
            ?.querySelectorAll('td[data-field]')[current.focusColumn]
          cell?.querySelector('input, select, textarea')?.focus()
        } else {
          onResultCellDblclick(props.tab, row, field.name)
        }
        break
      }
      case 'ArrowUp':
        focusGridCell(current.focusRow - 1, current.focusColumn, event.shiftKey)
        break
      case 'ArrowDown':
        focusGridCell(current.focusRow + 1, current.focusColumn, event.shiftKey)
        break
      case 'ArrowLeft':
        focusGridCell(current.focusRow, current.focusColumn - 1, event.shiftKey)
        break
      case 'ArrowRight':
        focusGridCell(current.focusRow, current.focusColumn + 1, event.shiftKey)
        break
      case 'Home':
        focusGridCell(event.ctrlKey || event.metaKey ? 0 : current.focusRow, 0, event.shiftKey)
        break
      case 'End':
        focusGridCell(
          event.ctrlKey || event.metaKey ? renderedRows.value.length - 1 : current.focusRow,
          visibleFields.value.length - 1,
          event.shiftKey
        )
        break
      case 'PageUp':
        focusGridCell(current.focusRow - GRID_PAGE_ROWS, current.focusColumn, event.shiftKey)
        break
      case 'PageDown':
        focusGridCell(current.focusRow + GRID_PAGE_ROWS, current.focusColumn, event.shiftKey)
        break
      case 'Escape':
        selection.value = null
        break
      default:
        handled = false
    }
    if (handled) event.preventDefault()
  }

  function clipboardTextOf(value) {
    return value === null || value === undefined ? '' : formatCellViewerText(value)
  }

  async function copyWithToast(text, message) {
    const copied = await copyToClipboard(text)
    await showMessage(copied ? message : t('复制失败'), copied ? 'success' : 'error')
  }

  function resetGridForFields() {
    sortState.value = []
    if (searchTimer) clearTimeout(searchTimer)
    resultSearch.value = ''
    searchTerm.value = ''
    searchFilterActive.value = false
    activeMatchIndex.value = 0
    hiddenColumns.value = new Set()
    selection.value = null
    renderLimit.value = 500
  }

  onUnmounted(() => {
    if (searchTimer) clearTimeout(searchTimer)
  })

  return {
    resultSearch,
    searchTerm,
    searchFilterActive,
    searchMatchLabel,
    searchMatches,
    visibleFields,
    displayRows,
    renderedRows,
    hiddenColumns,
    selection,
    selectionBounds,
    isRowFullySelected,
    selectionRowCount,
    selectionColumnCount,
    selectionCellCount,
    selectionStats,
    tableScrollRef,
    toggleSearchFilter,
    renderMore,
    sortOrder,
    sortClasses,
    sortIconName,
    toggleResultSort,
    setResultSort,
    clearResultSort,
    selectResultColumn,
    isColumnSelected,
    isSearchHit,
    isSearchActive,
    jumpToMatch,
    rowNumberOf,
    isCellSelected,
    onResultCellClick,
    onResultRowNumberClick,
    onResultGridKeydown,
    copyGridSelection,
    clipboardTextOf,
    copyWithToast,
    resetGridForFields,
    firstPage,
    prevPage,
    nextPage,
    lastPage,
    jumpToPage,
    limitSettingsDialog,
    autoLimit,
    limitCount,
    toggleLimitSettingsDialog
  }
}
