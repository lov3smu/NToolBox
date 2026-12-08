export function createTableColumns({ ensureTableState, saveTableViewConfig }) {
  function toggleColumnVisibility(tab, field) {
    ensureTableState(tab)
    const hidden = new Set(tab.hiddenFields)
    if (hidden.has(field)) hidden.delete(field)
    else hidden.add(field)
    tab.hiddenFields = [...hidden]
    const visibleCount = (tab.fieldOrder || []).filter((name) => !hidden.has(name)).length
    if (tab.frozenCount > visibleCount) tab.frozenCount = visibleCount
    saveTableViewConfig(tab)
  }

  function setColumnWidth(tab, field, width) {
    ensureTableState(tab)
    const value = Math.min(720, Math.max(60, Math.round(Number(width) || 0)))
    tab.fieldWidths = { ...tab.fieldWidths, [field]: value }
    saveTableViewConfig(tab)
  }

  function resetColumnWidths(tab) {
    ensureTableState(tab)
    tab.fieldWidths = {}
    saveTableViewConfig(tab)
  }

  function showAllColumns(tab) {
    ensureTableState(tab)
    tab.hiddenFields = []
    saveTableViewConfig(tab)
  }

  function setFrozenColumnCount(tab, count) {
    ensureTableState(tab)
    tab.frozenCount = Math.min(20, Math.max(0, Number(count) || 0))
    saveTableViewConfig(tab)
  }

  let draggedFieldName = null

  function onFieldDragStart(event, tab, fieldName) {
    draggedFieldName = fieldName
    event.dataTransfer.effectAllowed = 'move'
  }

  function onFieldDragOver(event) {
    event.dataTransfer.dropEffect = 'move'
  }

  function onFieldDrop(event, tab, fieldName) {
    if (!draggedFieldName || draggedFieldName === fieldName) return

    const fieldOrder = tab.fieldOrder || tab.queryResult.fields.map((field) => field.name)
    const draggedIndex = fieldOrder.indexOf(draggedFieldName)
    const targetIndex = fieldOrder.indexOf(fieldName)

    if (draggedIndex !== -1 && targetIndex !== -1) {
      const newOrder = [...fieldOrder]
      newOrder.splice(draggedIndex, 1)
      newOrder.splice(targetIndex, 0, draggedFieldName)
      tab.fieldOrder = newOrder
    }

    draggedFieldName = null
  }

  return {
    toggleColumnVisibility,
    setColumnWidth,
    resetColumnWidths,
    showAllColumns,
    setFrozenColumnCount,
    onFieldDragStart,
    onFieldDragOver,
    onFieldDrop
  }
}
