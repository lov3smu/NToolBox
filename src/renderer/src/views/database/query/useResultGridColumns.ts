import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { t } from '@/i18n'
import { clampFrozenCount, DEFAULT_RESULT_COLUMN_WIDTH, RESULT_ROW_INDEX_WIDTH } from '../resultGrid'

const RESULT_COLUMN_WIDTH_KEY = 'ntoolbox-db-result-column-widths'
const RESULT_FROZEN_KEY = 'ntoolbox-db-result-frozen'

// 结果网格列宽与冻结列：本地记忆、拖拽调整、冻结几何偏移
export function useResultGridColumns(props, { visibleFields, hiddenColumns, selection }) {
  function storageScopeKey() {
    return `${props.tab.connectionName || ''}|${props.tab.database || ''}`
  }

  function loadColumnWidths() {
    try {
      const all = JSON.parse(localStorage.getItem(RESULT_COLUMN_WIDTH_KEY) || '{}')
      return all?.[storageScopeKey()] || {}
    } catch {
      return {}
    }
  }

  function loadFrozenCount() {
    try {
      const all = JSON.parse(localStorage.getItem(RESULT_FROZEN_KEY) || '{}')
      return clampFrozenCount(all?.[storageScopeKey()], 6)
    } catch {
      return 0
    }
  }

  const columnWidths = ref(loadColumnWidths())
  const frozenCount = ref(loadFrozenCount())

  function saveColumnWidths() {
    try {
      const all = JSON.parse(localStorage.getItem(RESULT_COLUMN_WIDTH_KEY) || '{}')
      all[storageScopeKey()] = columnWidths.value
      localStorage.setItem(RESULT_COLUMN_WIDTH_KEY, JSON.stringify(all))
    } catch {
      // 本地存储不可用时忽略列宽记忆
    }
  }

  function setFrozenCount(value) {
    frozenCount.value = clampFrozenCount(value, visibleFields.value.length)
    try {
      const all = JSON.parse(localStorage.getItem(RESULT_FROZEN_KEY) || '{}')
      all[storageScopeKey()] = frozenCount.value
      localStorage.setItem(RESULT_FROZEN_KEY, JSON.stringify(all))
    } catch {
      // 本地存储不可用时忽略冻结列记忆
    }
  }

  const frozenOptions = computed(() => {
    const max = Math.min(6, visibleFields.value.length)
    const options = [{ value: 0, label: t('不冻结') }]
    for (let count = 1; count <= max; count += 1) {
      options.push({ value: count, label: t('前 {p0} 列', { p0: count }) })
    }
    return options
  })

  const rowIndexLeftStyle = '0px'

  function isFrozenField(fieldName) {
    if (!(frozenCount.value > 0)) return false
    const index = visibleFields.value.findIndex((field) => field.name === fieldName)
    return index >= 0 && index < frozenCount.value
  }

  function effectiveColumnWidth(fieldName) {
    const width = Number(columnWidths.value[fieldName])
    return width > 0 ? width : DEFAULT_RESULT_COLUMN_WIDTH
  }

  function frozenLeft(fieldName) {
    const index = visibleFields.value.findIndex((field) => field.name === fieldName)
    let left = RESULT_ROW_INDEX_WIDTH
    for (let i = 0; i < index; i += 1) left += effectiveColumnWidth(visibleFields.value[i].name)
    return left
  }

  function columnStyle(fieldName) {
    const saved = Number(columnWidths.value[fieldName])
    const frozen = isFrozenField(fieldName)
    const style: any = {}
    if (saved > 0) style.width = `${saved}px`
    else if (frozen) style.width = `${DEFAULT_RESULT_COLUMN_WIDTH}px`
    if (frozen) style.left = `${frozenLeft(fieldName)}px`
    return Object.keys(style).length ? style : undefined
  }

  let stopColumnResize = null

  function startColumnResize(event, fieldName) {
    if (event.button !== 0) return
    stopColumnResize?.()
    const th = event.currentTarget.closest('th')
    const startX = event.clientX
    const startWidth = th?.offsetWidth || 120
    const onMove = (moveEvent) => {
      const width = Math.min(720, Math.max(60, Math.round(startWidth + moveEvent.clientX - startX)))
      columnWidths.value = { ...columnWidths.value, [fieldName]: width }
    }
    const removeListeners = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      document.body.classList.remove('db-resizing-query')
      if (stopColumnResize === removeListeners) stopColumnResize = null
    }
    const onUp = () => {
      removeListeners()
      saveColumnWidths()
    }
    stopColumnResize = removeListeners
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    document.body.classList.add('db-resizing-query')
  }

  onBeforeUnmount(() => {
    stopColumnResize?.()
  })

  function hideColumn(fieldName) {
    if (visibleFields.value.length <= 1) return
    hiddenColumns.value.add(fieldName)
    frozenCount.value = clampFrozenCount(frozenCount.value, visibleFields.value.length)
    selection.value = null
  }

  function showAllColumns() {
    hiddenColumns.value.clear()
  }

  function syncFrozenCount(fieldCount) {
    frozenCount.value = clampFrozenCount(frozenCount.value, fieldCount)
  }

  watch(
    () => [props.tab.connectionName, props.tab.database].join('|'),
    () => {
      columnWidths.value = loadColumnWidths()
      frozenCount.value = clampFrozenCount(loadFrozenCount(), props.tab.queryResult?.fields?.length || 0)
    }
  )

  return {
    frozenCount,
    frozenOptions,
    rowIndexLeftStyle,
    isFrozenField,
    columnStyle,
    setFrozenCount,
    startColumnResize,
    hideColumn,
    showAllColumns,
    syncFrozenCount
  }
}
