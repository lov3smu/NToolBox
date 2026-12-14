import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import { t } from '@/i18n'

const DEFAULT_COLUMN_WIDTH = 150

// 表标签页列显示：可见字段、列宽拖拽、冻结偏移、字段信息与整列选中
export function useTableColumns(props) {
  const databaseStore: any = inject('database')
  const { resetColumnWidths, setColumnWidth, setFrozenColumnCount, showAllColumns, toggleColumnVisibility } =
    databaseStore

  const selectedColumn = ref(null)
  watch(
    () => props.tab.id,
    () => {
      selectedColumn.value = null
    }
  )

  function selectColumn(fieldName) {
    selectedColumn.value = selectedColumn.value === fieldName ? null : fieldName
  }

  function clearColumnSelection() {
    selectedColumn.value = null
  }

  function isColumnSelected(fieldName) {
    return selectedColumn.value === fieldName
  }

  const freezeOptions = [0, 1, 2, 3, 4, 5]
  const freezeSelectOptions = computed(() =>
    freezeOptions.map((count) => ({
      value: count,
      label: count === 0 ? t('不冻结') : t('前 {p0} 列', { p0: count })
    }))
  )

  const allFields = computed(() => {
    const order = props.tab.fieldOrder || []
    if (order.length) return order
    return (props.tab.queryResult?.fields || []).map((field) => field.name)
  })

  const fields = computed(() => {
    const hidden = props.tab.hiddenFields || []
    return allFields.value.filter((name) => !hidden.includes(name))
  })

  const hiddenFieldCount = computed(() => (props.tab.hiddenFields || []).length)

  function isFieldHidden(tab, fieldName) {
    return (tab.hiddenFields || []).includes(fieldName)
  }

  function columnWidth(tab, fieldName) {
    const width = Number(tab.fieldWidths?.[fieldName])
    return width > 0 ? width : DEFAULT_COLUMN_WIDTH
  }

  function isFrozenField(tab, fieldName) {
    if (!(tab.frozenCount > 0)) return false
    const index = fields.value.indexOf(fieldName)
    return index >= 0 && index < tab.frozenCount
  }

  function columnWidthStyle(tab, fieldName) {
    if (!isFrozenField(tab, fieldName) && !tab.fieldWidths?.[fieldName]) return undefined
    return { width: `${columnWidth(tab, fieldName)}px` }
  }

  function frozenStyle(tab, fieldName) {
    if (!isFrozenField(tab, fieldName)) return undefined
    let left = 56
    const index = fields.value.indexOf(fieldName)
    for (let i = 0; i < index; i++) {
      left += columnWidth(tab, fields.value[i])
    }
    return { left: `${left}px` }
  }

  let stopColumnResize = null

  function startColumnResize(event, tab, fieldName) {
    stopColumnResize?.()
    const th = event.currentTarget.closest('th')
    const startX = event.clientX
    const startWidth = th?.offsetWidth || columnWidth(tab, fieldName)
    const onMove = (moveEvent) => {
      const width = Math.min(720, Math.max(60, Math.round(startWidth + moveEvent.clientX - startX)))
      tab.fieldWidths = { ...(tab.fieldWidths || {}), [fieldName]: width }
    }
    const removeListeners = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      if (stopColumnResize === removeListeners) stopColumnResize = null
    }
    const onUp = () => {
      removeListeners()
      setColumnWidth(tab, fieldName, tab.fieldWidths?.[fieldName] || startWidth)
    }
    stopColumnResize = removeListeners
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  onBeforeUnmount(() => {
    stopColumnResize?.()
  })

  const columnMap = computed<Map<string, any>>(
    () => new Map((props.tab.columns || []).map((column: any) => [column.name, column]))
  )

  function columnMeta(fieldName: string) {
    return columnMap.value.get(fieldName)
  }

  function fieldTitle(fieldName) {
    const meta = columnMeta(fieldName)
    if (!meta) return fieldName
    return `${meta.name} ${meta.columnType || meta.dataType || ''}${meta.nullable ? '' : ' NOT NULL'}`
  }

  function isAutoIncrement(fieldName) {
    return /auto_increment/i.test(String(columnMeta(fieldName)?.extra || ''))
  }

  return {
    allFields,
    fields,
    hiddenFieldCount,
    isFieldHidden,
    columnWidthStyle,
    frozenStyle,
    isFrozenField,
    startColumnResize,
    columnMeta,
    fieldTitle,
    isAutoIncrement,
    selectColumn,
    clearColumnSelection,
    isColumnSelected,
    selectedColumn,
    freezeSelectOptions,
    resetColumnWidths,
    setFrozenColumnCount,
    showAllColumns,
    toggleColumnVisibility
  }
}
