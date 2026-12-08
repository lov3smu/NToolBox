// 结果集未提交修改的状态：重置、计数与判断（纯函数，无外部依赖）

export function resetResultChanges(result) {
  result.rowEdits = {}
  result.rowDeletes = {}
  result.rowInserts = []
  result.selectedRows = {}
}

export function getResultPendingCounts(result) {
  return {
    updated: Object.values((result?.rowEdits || {}) as Record<string, any>).filter(
      (entry: any) => Object.keys(entry.values || {}).length > 0
    ).length,
    deleted: Object.keys(result?.rowDeletes || {}).length,
    inserted: result?.rowInserts?.length || 0
  }
}

export function hasResultPendingChanges(result) {
  const counts = getResultPendingCounts(result)
  return counts.updated + counts.deleted + counts.inserted > 0
}
