import { computed, inject } from 'vue'
import { t } from '@/i18n'
import { formatBytes, getNullText, isBinaryValue } from '../cellFormat'

// 表标签页数据与分页：行视图映射、行号、每页条数与搜索清除
export function useTableData(props, { fields, isFrozenField, frozenStyle, isEditableColumn }) {
  const databaseStore: any = inject('database')
  const {
    canEditTable,
    firstPage,
    formatCellValue,
    jumpToPage,
    isLazyCell,
    lastPage,
    nextPage,
    prevPage,
    rowKey,
    searchTableData,
    setTablePageSize
  } = databaseStore

  const pageSizeOptions = [50, 100, 200, 500]

  const rows = computed(() => props.tab.queryResult?.rows || [])

  const colSpan = computed(() => fields.value.length + 1 + (canEditTable(props.tab) ? 1 : 0))

  const displayRows = computed(() => {
    const tab = props.tab
    const editable = canEditTable(tab)
    const fieldList = fields.value
    const rowDeletes = tab.rowDeletes || {}
    const rowEdits = tab.rowEdits || {}
    const selectedRows = tab.selectedRows || {}
    return rows.value.map((row, index) => {
      const key = rowKey(tab, row)
      const deleted = Boolean(key && rowDeletes[key])
      const editValues = key && rowEdits[key] ? rowEdits[key].values : null
      const cells = fieldList.map((fieldName) => {
        const lazy = isLazyCell(tab, fieldName)
        const edited = Boolean(editValues && Object.prototype.hasOwnProperty.call(editValues, fieldName))
        let value = row[fieldName]
        if (!deleted && edited) {
          value = editValues[fieldName]
        }
        const isNullValue = value === null || value === undefined
        return {
          field: fieldName,
          editable: editable && isEditableColumn(fieldName),
          edited: !deleted && edited,
          frozen: isFrozenField(tab, fieldName),
          frozenStyle: frozenStyle(tab, fieldName),
          text: lazy
            ? isNullValue
              ? getNullText()
              : t('[二进制 {p0}]', { p0: formatBytes(value) })
            : formatCellValue(value),
          class: {
            'is-null': isNullValue,
            'is-binary': lazy ? !isNullValue : isBinaryValue(value),
            'is-json': !lazy && isStructuredValue(value)
          }
        }
      })
      return {
        row,
        index,
        key,
        renderKey: key || `row-${index}`,
        deleted,
        updated: Boolean(key && rowEdits[key]),
        selected: Boolean(key && selectedRows[key]),
        cells
      }
    })
  })

  function isStructuredValue(value) {
    return value !== null && typeof value === 'object' && !(value instanceof Date) && !isBinaryValue(value)
  }

  function rowNumber(index) {
    const page = props.tab.queryResult?.currentPage || 1
    const size = props.tab.queryResult?.pageSize || props.tab.pageSize || 100
    return (page - 1) * size + index + 1
  }

  function onPageSizeChange(value) {
    setTablePageSize(props.tab, value)
  }

  function clearSearch(tab) {
    tab.searchKeyword = ''
    searchTableData(tab)
  }

  return {
    pageSizeOptions,
    rows,
    colSpan,
    displayRows,
    rowNumber,
    onPageSizeChange,
    clearSearch,
    firstPage,
    prevPage,
    nextPage,
    lastPage,
    jumpToPage,
    searchTableData
  }
}
