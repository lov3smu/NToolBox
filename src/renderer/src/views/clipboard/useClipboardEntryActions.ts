import { ref } from 'vue'
import { useToast } from '@/composables'
import { t } from '@/i18n'
import { clipboardClear, clipboardCopy, clipboardRemove, clipboardTogglePin } from '@/ipc'

// 历史记录操作：复制、置顶、删除、批量操作与清空确认
export function useClipboardEntryActions({
  selecting,
  selectedIds,
  selectedPinnedIds,
  selectedUnpinnedIds,
  toggleEntrySelection,
  refreshHistory
}) {
  const { showSuccess, showError, showInfo } = useToast()

  const clearVisible = ref(false)
  const bulkDeleteVisible = ref(false)

  function onEntryActivate(entry) {
    if (selecting.value) toggleEntrySelection(entry.id)
    else copyEntry(entry)
  }

  async function bulkTogglePin(pinned) {
    const ids = pinned ? selectedUnpinnedIds.value : selectedPinnedIds.value
    if (!ids.length) return
    let changed = 0
    for (const id of ids) {
      if (await clipboardTogglePin(id)) changed += 1
    }
    await refreshHistory()
    if (changed === ids.length) showSuccess(t('已更新 {count} 条记录的置顶状态', { count: changed }))
    else showError(t('部分记录的置顶状态更新失败'))
  }

  async function bulkDelete() {
    bulkDeleteVisible.value = false
    const ids = [...selectedIds.value]
    if (!ids.length) return
    let removed = 0
    for (const id of ids) {
      if (await clipboardRemove(id)) removed += 1
    }
    selectedIds.value = []
    selecting.value = false
    await refreshHistory()
    if (removed === ids.length) showSuccess(t('已删除 {count} 条记录', { count: removed }))
    else showError(t('部分记录删除失败'))
  }

  async function copyEntry(entry) {
    const ok = await clipboardCopy(entry.id)
    if (ok) showSuccess(t('已复制到剪贴板'))
    else showError(t('复制失败'))
  }

  async function togglePin(entry) {
    const nextPinned = !entry.pinned
    const ok = await clipboardTogglePin(entry.id)
    if (ok) showInfo(nextPinned ? t('已置顶') : t('已取消置顶'))
    else showError(t('操作失败'))
  }

  async function removeEntry(entry) {
    const ok = await clipboardRemove(entry.id)
    if (ok) showSuccess(t('已删除该记录'))
    else showError(t('删除失败'))
  }

  async function clearAll() {
    clearVisible.value = false
    const ok = await clipboardClear()
    if (ok) {
      selectedIds.value = []
      selecting.value = false
      await refreshHistory()
      showSuccess(t('已清空剪贴板历史'))
    } else {
      showError(t('清空失败'))
    }
  }

  return {
    clearVisible,
    bulkDeleteVisible,
    onEntryActivate,
    bulkTogglePin,
    bulkDelete,
    copyEntry,
    togglePin,
    removeEntry,
    clearAll
  }
}
