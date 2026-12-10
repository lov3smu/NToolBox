import { inject } from 'vue'

// 结果集编辑：行选择、单元格编辑、新增/删除行、待提交变更与提交
export function useQueryResultEditing(props, { isEditableResultField }) {
  const databaseStore: any = inject('database')
  const {
    addResultRow,
    canEditResult,
    deleteResultRow,
    discardResultChanges,
    getResultCellValue,
    getResultPendingCounts,
    hasResultPendingChanges,
    isResultCellEdited,
    isResultRowDeleted,
    isResultRowUpdated,
    openCellViewer,
    previewResultChanges,
    removeResultNewRow,
    restoreResultDeletedRow,
    resultColumnMeta,
    saveResultChanges,
    setResultNewRowValue,
    toggleResultEditMode,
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
    discardResultChanges,
    hasResultPendingChanges,
    isResultCellEdited,
    isResultRowDeleted,
    isResultRowUpdated,
    pendingResultCounts,
    previewResultChanges,
    removeResultNewRow,
    restoreResultDeletedRow,
    saveResultChanges,
    setResultNewRowValue,
    toggleResultEditMode,
    updateResultCell,
    onResultCellDblclick
  }
}
