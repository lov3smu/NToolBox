import { computed, ref } from 'vue'
import { useToast } from '@/composables'
import { t } from '@/i18n'
import { imageHostClearHistory, imageHostRemoveHistory, imageHostState } from '@/ipc'

// 上传记录分页、删除/清空确认与结果回填
export function useImageHostHistory() {
  const { showError, showInfo } = useToast()

  const history = ref<any[]>([])
  const historyTotal = ref(0)
  const historyHasMore = ref(false)
  const historyLoading = ref(false)
  const pendingConfirm = ref(null)

  const confirmVisible = computed(() => Boolean(pendingConfirm.value))
  const confirmTitle = computed(() => (pendingConfirm.value?.kind === 'record' ? t('删除记录') : t('清空记录')))
  const confirmMessage = computed(() => pendingConfirm.value?.message || '')

  function applyHistoryPage(page, append = false) {
    if (!page || !Array.isArray(page.items)) return
    history.value = append ? [...history.value, ...page.items] : page.items
    historyTotal.value = Number(page.total) || 0
    historyHasMore.value = page.hasMore === true
  }

  async function loadMoreHistory() {
    if (historyLoading.value || !historyHasMore.value) return
    historyLoading.value = true
    try {
      const state = await imageHostState({ offset: history.value.length })
      applyHistoryPage(state?.history, true)
    } finally {
      historyLoading.value = false
    }
  }

  function requestRemoveRecord(record) {
    pendingConfirm.value = {
      kind: 'record',
      id: record.id,
      message: t('确定删除「{name}」这条上传记录吗？图床上的图片不会被删除。', { name: record.name })
    }
  }

  async function removeRecord(id) {
    const response = await imageHostRemoveHistory(id)
    if (response?.success) {
      applyHistoryPage(response.history)
      showInfo(t('已删除该条上传记录'))
    } else {
      showError(t('删除记录失败'))
    }
  }

  function requestClearHistory() {
    if (!historyTotal.value) return
    pendingConfirm.value = {
      kind: 'clear',
      message: t('确定要清空全部上传记录吗？该操作不会删除图床上的图片。')
    }
  }

  async function clearHistory() {
    const response = await imageHostClearHistory()
    if (response?.success) {
      applyHistoryPage(response.history)
      showInfo(t('已清空上传记录'))
    } else {
      showError(t('清空记录失败'))
    }
  }

  async function handleConfirm() {
    const action = pendingConfirm.value
    pendingConfirm.value = null
    if (!action) return
    if (action.kind === 'record') await removeRecord(action.id)
    else if (action.kind === 'clear') await clearHistory()
  }

  return {
    history,
    historyTotal,
    historyHasMore,
    historyLoading,
    pendingConfirm,
    confirmVisible,
    confirmTitle,
    confirmMessage,
    applyHistoryPage,
    loadMoreHistory,
    requestRemoveRecord,
    requestClearHistory,
    handleConfirm
  }
}
