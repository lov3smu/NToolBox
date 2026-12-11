import { computed, inject, nextTick, watch } from 'vue'
import { t } from '@/i18n'
import {
  countFilterConditions,
  fieldFilterCount as countFieldConditions,
  findConditionByField,
  formatFilterTreeExpression
} from '../filterTree'

const TEXT_OPERATORS = ['=', '!=', 'LIKE', 'NOT LIKE', 'IN', 'NOT IN', 'BETWEEN', 'IS NULL', 'IS NOT NULL']
const COMPARISON_OPERATORS = ['=', '!=', '>', '>=', '<', '<=', 'IN', 'NOT IN', 'BETWEEN', 'IS NULL', 'IS NOT NULL']

// 表标签页筛选与排序：运算符选项、条件/排序列表增删、表头排序联动与筛选聚焦
export function useTableFilters(props, { allFields, columnMeta }) {
  const databaseStore: any = inject('database')
  const {
    addTableFilter,
    addTableFilterGroup,
    addTableSort,
    applyTableFilters,
    changeTableSortField,
    changeTableSortOrder,
    clearTableSort,
    defaultFilterOperator,
    isComparisonColumn,
    moveTableSort,
    onFieldDragOver,
    onFieldDragStart,
    onFieldDrop,
    openCellFilterMenu,
    prepareTableFilter,
    removeTableFilter,
    removeTableSort,
    resetTableFilters,
    showFieldSortMenu,
    toggleFieldSort
  } = databaseStore

  const OPERATOR_LABELS = {
    '=': t('等于 (=)'),
    '!=': t('不等于 (!=)'),
    '>': t('大于 (>)'),
    '>=': t('大于等于 (>=)'),
    '<': t('小于 (<)'),
    '<=': t('小于等于 (<=)'),
    LIKE: t('包含 (LIKE)'),
    'NOT LIKE': t('不包含 (NOT LIKE)'),
    IN: t('在列表中 (IN)'),
    'NOT IN': t('不在列表中 (NOT IN)'),
    BETWEEN: t('介于 (BETWEEN)'),
    'IS NULL': t('为空'),
    'IS NOT NULL': t('不为空')
  }

  const connectorOptions = computed(() => [
    { value: 'AND', label: t('且') },
    { value: 'OR', label: t('或') }
  ])

  const fieldOptions = computed(() => (props.tab.columns || []).map((column) => column.name))

  const activeFilterCount = computed(() => countFilterConditions(props.tab.filters))

  function fieldFilterCount(fieldName) {
    return countFieldConditions(props.tab.filters, fieldName)
  }

  const filterExpressionText = computed(() =>
    formatFilterTreeExpression(props.tab.filters, {
      andText: t('且'),
      orText: t('或'),
      describe: (condition) => {
        const label = operatorLabel(condition.operator)
        if (!condition.field) return ''
        if (['IS NULL', 'IS NOT NULL'].includes(condition.operator)) return `${condition.field} ${label}`
        const value = condition.value === undefined || condition.value === null ? '' : String(condition.value)
        return `${condition.field} ${label} ${value}`.trim()
      }
    })
  )

  const filterInputRefs = new Map()

  function setFilterInputRef(filter, el) {
    if (el) filterInputRefs.set(filter, el)
    else filterInputRefs.delete(filter)
  }

  watch(
    () => props.tab.filterFocus,
    (request) => {
      if (!request?.field) return
      nextTick(() => {
        const filter = findConditionByField(props.tab.filters, request.field)
        filterInputRefs.get(filter)?.focus()
      })
    }
  )

  function sortIndex(tab, fieldName) {
    return (tab.sorts || []).findIndex((item) => item.field === fieldName)
  }

  function sortOrder(tab, fieldName) {
    return (tab.sorts || []).find((item) => item.field === fieldName)?.order || ''
  }

  function nextSortField(tab) {
    return allFields.value.find((name) => !(tab.sorts || []).some((item) => item.field === name)) || ''
  }

  function filterPlaceholder(operator) {
    if (operator === 'IN' || operator === 'NOT IN') return t('多个值用英文逗号分隔')
    if (operator === 'BETWEEN') return t('起止值用逗号分隔')
    if (operator === 'LIKE' || operator === 'NOT LIKE') return t('使用 % 作为通配符')
    return t('筛选值')
  }

  function operatorsFor(fieldName) {
    return isComparisonColumn(columnMeta(fieldName)) ? COMPARISON_OPERATORS : TEXT_OPERATORS
  }

  function operatorLabel(operator) {
    return OPERATOR_LABELS[operator] || operator
  }

  function operatorOptionsFor(fieldName) {
    return operatorsFor(fieldName).map((operator) => ({ value: operator, label: operatorLabel(operator) }))
  }

  function onFilterFieldChange(tab, filter) {
    const allowed = operatorsFor(filter.field)
    if (!allowed.includes(filter.operator)) {
      filter.operator = defaultFilterOperator(columnMeta(filter.field))
    }
  }

  return {
    addTableFilter,
    addTableFilterGroup,
    addTableSort,
    applyTableFilters,
    changeTableSortField,
    changeTableSortOrder,
    clearTableSort,
    connectorOptions,
    fieldOptions,
    activeFilterCount,
    filterExpressionText,
    fieldFilterCount,
    setFilterInputRef,
    sortIndex,
    sortOrder,
    nextSortField,
    filterPlaceholder,
    operatorOptionsFor,
    onFilterFieldChange,
    onFieldDragOver,
    onFieldDragStart,
    onFieldDrop,
    openCellFilterMenu,
    prepareTableFilter,
    removeTableFilter,
    removeTableSort,
    resetTableFilters,
    showFieldSortMenu,
    toggleFieldSort,
    moveTableSort
  }
}
