import { createTableState } from './tableState'
import { createTableEditing } from './tableEditing'
import { createTableData } from './tableData'
import { createTableCommit } from './tableCommit'
import { createTableFilters } from './tableFilters'
import { createTableSorting } from './tableSorting'
import { createTableColumns } from './tableColumns'
import { createTableStructure } from './tableStructure'
import { createTableRowSql } from './tableRowSql'

export function createTableOps(state, api, options: any = {}) {
  const {
    connections,
    defaultPageSize,
    lastExecutedSql,
    lastExecutedTime,
    selectedDatabase,
    sqlPreviewDialog,
    cellFilterMenu
  } = state

  const tableState = createTableState({ connections, defaultPageSize })
  const editing = createTableEditing({ api, ensureTableState: tableState.ensureTableState })
  const data = createTableData({
    api,
    ensureTableState: tableState.ensureTableState,
    confirmDiscardPending: editing.confirmDiscardPending,
    selectedDatabase,
    lastExecutedSql,
    lastExecutedTime,
    options
  })
  const commit = createTableCommit({
    api,
    ensureTableState: tableState.ensureTableState,
    hasPendingChanges: editing.hasPendingChanges,
    engineForConnection: tableState.engineForConnection,
    executeTableQuery: data.executeTableQuery,
    sqlPreviewDialog
  })
  const filters = createTableFilters({
    api,
    ensureTableState: tableState.ensureTableState,
    confirmDiscardPending: editing.confirmDiscardPending,
    executeTableQuery: data.executeTableQuery,
    syncSortState: tableState.syncSortState,
    cellFilterMenu
  })
  const sorting = createTableSorting({
    ensureTableState: tableState.ensureTableState,
    confirmDiscardPending: editing.confirmDiscardPending,
    executeTableQuery: data.executeTableQuery,
    syncSortState: tableState.syncSortState
  })
  const columns = createTableColumns({
    ensureTableState: tableState.ensureTableState,
    saveTableViewConfig: tableState.saveTableViewConfig
  })
  const structure = createTableStructure({ api })
  const rowSql = createTableRowSql({
    api,
    ensureTableState: tableState.ensureTableState,
    engineForConnection: tableState.engineForConnection,
    getCellValue: editing.getCellValue,
    isRowSelected: editing.isRowSelected,
    isRowDeleted: editing.isRowDeleted,
    resolveLazyRowValues: editing.resolveLazyRowValues
  })

  const { openTable, executeTableQuery, setTablePageSize } = data
  const {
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
    updateCell,
    toggleRowSelection,
    toggleAllRows,
    isAllSelected,
    deleteSelectedRows,
    deleteRow,
    restoreDeletedRow,
    discardTableChanges,
    addRow,
    setNewRowValue,
    removeNewRow,
    duplicateRow
  } = editing
  const { buildPendingSqlForTab, previewChanges, saveTableChanges } = commit
  const {
    isComparisonColumn,
    defaultFilterOperator,
    addTableFilter,
    addTableFilterGroup,
    removeTableFilter,
    prepareTableFilter,
    clearTableFieldFilters,
    applyTableFilters,
    searchTableData,
    resetTableFilters,
    openCellFilterMenu,
    hideCellFilterMenu,
    applyCellFilter
  } = filters
  const {
    applyTableSort,
    setTableSort,
    addTableSort,
    appendTableSort,
    clearTableSort,
    changeTableSortOrder,
    changeTableSortField,
    moveTableSort,
    removeTableSort
  } = sorting
  const {
    toggleColumnVisibility,
    setColumnWidth,
    resetColumnWidths,
    showAllColumns,
    setFrozenColumnCount,
    onFieldDragStart,
    onFieldDragOver,
    onFieldDrop
  } = columns
  const { deleteTable, emptyTable, truncateTable, copyTable, dumpTable, renameTable, refreshTable } = structure
  const { buildInsertSqlForRows, copyRowsAsInsert, copyRowAsInsert } = rowSql

  return {
    openTable,
    executeTableQuery,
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
    updateCell,
    toggleRowSelection,
    toggleAllRows,
    isAllSelected,
    deleteSelectedRows,
    deleteRow,
    restoreDeletedRow,
    discardTableChanges,
    addRow,
    setNewRowValue,
    removeNewRow,
    duplicateRow,
    buildInsertSqlForRows,
    copyRowsAsInsert,
    copyRowAsInsert,
    buildPendingSql: buildPendingSqlForTab,
    previewChanges,
    saveTableChanges,
    addTableFilter,
    addTableFilterGroup,
    removeTableFilter,
    prepareTableFilter,
    clearTableFieldFilters,
    applyTableFilters,
    searchTableData,
    resetTableFilters,
    defaultFilterOperator,
    isComparisonColumn,
    setTableSort,
    applyTableSort,
    addTableSort,
    appendTableSort,
    clearTableSort,
    changeTableSortOrder,
    changeTableSortField,
    moveTableSort,
    removeTableSort,
    toggleColumnVisibility,
    setColumnWidth,
    resetColumnWidths,
    showAllColumns,
    setFrozenColumnCount,
    openCellFilterMenu,
    hideCellFilterMenu,
    applyCellFilter,
    setTablePageSize,
    onFieldDragStart,
    onFieldDragOver,
    onFieldDrop,
    deleteTable,
    emptyTable,
    truncateTable,
    copyTable,
    dumpTable,
    renameTable,
    refreshTable
  }
}
