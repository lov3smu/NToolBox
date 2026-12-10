import { t } from '@/i18n'
import {
  collectInvalidConditions,
  createFilterCondition,
  createFilterGroup,
  findConditionByField,
  pruneEmptyGroups,
  removeConditionsByField
} from '../filterTree'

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

  function addTableFilter(tab, nodes) {
    ensureTableState(tab)
    const target = Array.isArray(nodes) ? nodes : tab.filters
    const column = tab.columns[0]
    target.push(createFilterCondition(column?.name || '', defaultFilterOperator(column)))
  }

  function addTableFilterGroup(tab, nodes) {
    ensureTableState(tab)
    const target = Array.isArray(nodes) ? nodes : tab.filters
    target.push(createFilterGroup())
  }

  function removeTableFilter(tab, nodes, index) {
    const target = Array.isArray(nodes) ? nodes : tab.filters
    target.splice(index, 1)
    tab.filters = pruneEmptyGroups(tab.filters)
  }

  function prepareTableFilter(tab, fieldName) {
    ensureTableState(tab)
    if (!fieldName) return
    if (!findConditionByField(tab.filters, fieldName)) {
      const column = tab.columns.find((item) => item.name === fieldName)
      tab.filters.push(createFilterCondition(fieldName, defaultFilterOperator(column)))
    }
    tab.filterSortOpen = true
    tab.filterFocus = { field: fieldName, token: Date.now() }
  }

  async function clearTableFieldFilters(tab, fieldName) {
    ensureTableState(tab)
    const remaining = removeConditionsByField(tab.filters, fieldName)
    if (remaining.length === tab.filters.length) return
    if (!(await confirmDiscardPending(tab))) return
    tab.filters = pruneEmptyGroups(remaining)
    await executeTableQuery(tab, 1)
  }

  async function applyTableFilters(tab) {
    ensureTableState(tab)
    const invalid = collectInvalidConditions(tab.filters)
    if (invalid.length) {
      const missingField = invalid.some((filter) => !filter.field)
      await api.showMessage(missingField ? t('请选择筛选字段') : t('请填写筛选值'), 'warning')
      return
    }
    if (!(await confirmDiscardPending(tab))) return
    tab.filters = pruneEmptyGroups(tab.filters)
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
      ...pruneEmptyGroups(removeConditionsByField(tab.filters, fieldName)),
      { connector: 'AND', field: fieldName, operator, value: filterValue }
    ]
    await executeTableQuery(tab, 1)
  }

  return {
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
  }
}
