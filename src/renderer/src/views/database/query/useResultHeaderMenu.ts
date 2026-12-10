import { nextTick, onMounted, onUnmounted, ref } from 'vue'
import { focusFirstMenuItem, handleMenuKeydown } from '@/utils/menuKeyboard'

// 查询结果表头「更多」菜单：排序（升/降/清除）与隐藏此列
export function useResultHeaderMenu(props, grid, columns) {
  const { setResultSort, clearResultSort, sortOrder } = grid
  const { hideColumn } = columns

  const resultHeaderMenuRef = ref(null)
  const resultHeaderMenu = ref({ show: false, x: 0, y: 0, fieldName: '' })

  function closeResultHeaderMenu() {
    if (!resultHeaderMenu.value.show) return
    resultHeaderMenu.value = { ...resultHeaderMenu.value, show: false }
  }

  function openResultHeaderMenu(event, fieldName) {
    const menu = resultHeaderMenu.value
    if (menu.show && menu.fieldName === fieldName) {
      closeResultHeaderMenu()
      return
    }
    resultHeaderMenu.value = { show: true, x: event.clientX, y: event.clientY, fieldName }
    nextTick(() => focusFirstMenuItem(resultHeaderMenuRef.value))
  }

  function onResultHeaderMenuKeydown(event) {
    handleMenuKeydown(event, resultHeaderMenuRef.value, closeResultHeaderMenu)
  }

  function headerMenuSort(direction) {
    const { fieldName } = resultHeaderMenu.value
    closeResultHeaderMenu()
    if (fieldName) setResultSort(fieldName, direction)
  }

  function headerMenuClearSort() {
    const { fieldName } = resultHeaderMenu.value
    closeResultHeaderMenu()
    if (fieldName && sortOrder(fieldName)) clearResultSort(fieldName)
  }

  function headerMenuHideColumn() {
    const { fieldName } = resultHeaderMenu.value
    closeResultHeaderMenu()
    if (fieldName) hideColumn(fieldName)
  }

  function onDocumentPointerDown(event) {
    if (!resultHeaderMenu.value.show) return
    if (resultHeaderMenuRef.value?.contains(event.target)) return
    closeResultHeaderMenu()
  }

  function onDocumentKeydown(event) {
    if (event.key !== 'Escape') return
    closeResultHeaderMenu()
  }

  onMounted(() => {
    window.addEventListener('mousedown', onDocumentPointerDown)
    window.addEventListener('keydown', onDocumentKeydown)
  })

  onUnmounted(() => {
    window.removeEventListener('mousedown', onDocumentPointerDown)
    window.removeEventListener('keydown', onDocumentKeydown)
  })

  return {
    resultHeaderMenuRef,
    resultHeaderMenu,
    openResultHeaderMenu,
    closeResultHeaderMenu,
    onResultHeaderMenuKeydown,
    headerMenuSort,
    headerMenuClearSort,
    headerMenuHideColumn
  }
}
