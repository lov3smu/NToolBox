import { t } from '@/i18n'

export function createTableFilters({
  api,
  ensureTableState,
  confirmDiscardPending,
  executeTableQuery,
  syncSortState,
  cellFilterMenu
}) {
  function isComparisonColumn(column) {
    const type = String(column?.dataType || column?.columnType || '').toLowerCase()
    return /int|decimal|numeric|float|double|real|year|bit|date|time/.test(type)
  }

  function defaultFilterOperator(column) {
    return isComparisonColumn(column) ? '=' : 'LIKE'
  }

  function addTableFilter(tab) {
    ensureTableState(tab)
    const column = tab.columns[0]
    tab.filters.push({
      field: column?.name || '',
      operator: defaultFilterOperator(column),
      value: '',
      connector: 'AND'
    })
  }

  function removeTableFilter(tab, index) {
    tab.filters.splice(index, 1)
  }

  function prepareTableFilter(tab, fieldName) {
    ensureTableState(tab)
    if (!fieldName) return
    if (!tab.filters.some((filter) => filter.field === fieldName)) {
      const column = tab.columns.find((item) => item.name === fieldName)
      tab.filters.push({
        field: fieldName,
        operator: defaultFilterOperator(column),
        value: '',
        connector: 'AND'
      })
    }
    tab.filterSortOpen = true
    tab.filterFocus = { field: fieldName, token: Date.now() }
  }

  async function clearTableFieldFilters(tab, fieldName) {
    ensureTableState(tab)
    const remaining = tab.filters.filter((filter) => filter.field !== fieldName)
    if (remaining.length === tab.filters.length) return
    if (!(await confirmDiscardPending(tab))) return
    tab.filters = remaining
    await executeTableQuery(tab, 1)
  }

  async function applyTableFilters(tab) {
    ensureTableState(tab)
    for (const filter of tab.filters) {
      if (!filter.field) {
        await api.showMessage(t('请选择筛选字段'), 'warning')
        return
      }
      if (!['IS NULL', 'IS NOT NULL'].includes(filter.operator) && filter.value === '') {
        await api.showMessage(t('请填写筛选值'), 'warning')
        return
      }
    }
    if (!(await confirmDiscardPending(tab))) return
    await executeTableQuery(tab, 1)
  }

  async function searchTableData(tab) {
    ensureTableState(tab)
    if (!(await confirmDiscardPending(tab))) return
    await executeTableQuery(tab, 1)
  }

  async function resetTableFilters(tab) {
    ensureTableState(tab)
    if (!(await confirmDiscardPending(tab))) return
    tab.filters = []
    tab.searchKeyword = ''
    tab.sorts = []
    syncSortState(tab)
    await executeTableQuery(tab, 1)
  }

  function openCellFilterMenu(event, tab, fieldName, value) {
    cellFilterMenu.value = {
      show: true,
      x: event.clientX,
      y: event.clientY,
      tab,
      fieldName,
      value
    }
  }

  function hideCellFilterMenu() {
    cellFilterMenu.value.show = false
  }

  async function applyCellFilter(operator) {
    const { tab, fieldName, value } = cellFilterMenu.value
    hideCellFilterMenu()
    if (!tab || !fieldName) return
    ensureTableState(tab)
    if (!(await confirmDiscardPending(tab))) return
    const raw = value === null || value === undefined ? '' : String(value)
    const filterValue = operator === 'LIKE' ? `%${raw}%` : raw
    tab.filters = [
      ...tab.filters.filter((filter) => filter.field !== fieldName),
      { connector: 'AND', field: fieldName, operator, value: filterValue }
    ]
    await executeTableQuery(tab, 1)
  }

  return {
    isComparisonColumn,
    defaultFilterOperator,
    addTableFilter,
    removeTableFilter,
    prepareTableFilter,
    clearTableFieldFilters,
    applyTableFilters,
    searchTableData,
    resetTableFilters,
    openCellFilterMenu,
    hideCellFilterMenu,
    applyCellFilter
  }
}
