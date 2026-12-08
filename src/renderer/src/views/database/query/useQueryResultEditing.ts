import { inject } from 'vue'

// 结果集编辑：行选择、单元格编辑、新增/删除行、待提交变更与提交
export function useQueryResultEditing(props, { isEditableResultField }) {
  const databaseStore: any = inject('database')
  const {
    addResultRow,
    canEditResult,
    deleteResultRow,
    deleteSelectedResultRows,
    discardResultChanges,
    getResultCellValue,
    getResultPendingCounts,
    hasResultPendingChanges,
    isAllResultRowsSelected,
    isResultCellEdited,
    isResultRowDeleted,
    isResultRowSelected,
    isResultRowUpdated,
    openCellViewer,
    previewResultChanges,
    removeResultNewRow,
    restoreResultDeletedRow,
    resultColumnMeta,
    saveResultChanges,
    setResultNewRowValue,
    toggleAllResultRows,
    toggleResultEditMode,
    toggleResultRowSelection,
    updateResultCell
  } = databaseStore

  function pendingResultCounts(result) {
    return getResultPendingCounts(result)
  }

  function onResultCellDblclick(tab, row, fieldName) {
    const result = tab.queryResult
    if (result.editMode && !isResultRowDeleted(result, row) && isEditableResultField(result, fieldName)) return
    const meta = resultColumnMeta(result, fieldName)
    openCellViewer(fieldName, meta?.columnType || '', getResultCellValue(result, row, fieldName))
  }

  return {
    addResultRow,
    canEditResult,
    deleteResultRow,
    deleteSelectedResultRows,
    discardResultChanges,
    hasResultPendingChanges,
    isAllResultRowsSelected,
    isResultCellEdited,
    isResultRowDeleted,
    isResultRowSelected,
    isResultRowUpdated,
    pendingResultCounts,
    previewResultChanges,
    removeResultNewRow,
    restoreResultDeletedRow,
    saveResultChanges,
    setResultNewRowValue,
    toggleAllResultRows,
    toggleResultEditMode,
    toggleResultRowSelection,
    updateResultCell,
    onResultCellDblclick
  }
}
