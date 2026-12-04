import { ref } from 'vue'
import { startResourceDrag } from '@/composables'
import { encodeSendResource, isImagePath } from '@shared/sendTo'

// 工具栏交互：排序菜单、紧凑模式与图片条目拖拽
export function useExplorerToolbar({ sortField, sortOrder }) {
  const sortMenu = ref({ show: false, x: 0, y: 0 })
  const compactMode = ref(false)

  function toggleSortMenu(event) {
    if (sortMenu.value.show) {
      sortMenu.value.show = false
      return
    }
    const rect = event.currentTarget.getBoundingClientRect()
    sortMenu.value = {
      show: true,
      x: Math.max(8, Math.min(rect.left, window.innerWidth - 192)),
      y: rect.bottom + 4
    }
  }

  function selectSort(option) {
    sortField.value = option.field
    sortOrder.value = option.order
    sortMenu.value.show = false
  }

  function onItemDragStart(event, item) {
    if (item.isDirectory || !isImagePath(item.path)) {
      event.preventDefault()
      return
    }
    const resource = startResourceDrag({ kind: 'image', title: item.name, path: item.path })
    if (!resource) {
      event.preventDefault()
      return
    }
    event.dataTransfer.setData('application/x-ntb-resource', encodeSendResource(resource))
    event.dataTransfer.setData('text/plain', item.path)
    event.dataTransfer.effectAllowed = 'copy'
  }

  return {
    sortMenu,
    compactMode,
    toggleSortMenu,
    selectSort,
    onItemDragStart
  }
}
