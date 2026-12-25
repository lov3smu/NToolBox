import { nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { QUICK_KIND_LABELS, useSearchQuery } from './useSearchQuery'
import { useSearchSources } from './useSearchSources'
import { useSearchResults } from './useSearchResults'
import { useRecentItems } from './useRecentItems'
import { useKeyboardNavigation } from './useKeyboardNavigation'

// 全局搜索弹窗总装配：输入 / 资源 / 结果 / 最近项 / 键盘导航，并返回全部模板绑定
export function useSearchModal(props, emit) {
  const router = useRouter()
  const searchInput = ref(null)
  const modalRef = ref(null)
  const resultsRef = ref(null)
  const activeIndex = ref(0)
  const pendingAction = ref(null)
  let previousFocus = null

  function close() {
    emit('close')
  }

  const query = useSearchQuery({ searchInput, close })
  const recent = useRecentItems({ router, close })
  const sources = useSearchSources({ recentList: recent.recentList })
  const results = useSearchResults({
    router,
    searchQuery: query.searchQuery,
    activeIndex,
    pluginCommands: sources.pluginCommands,
    resourceData: sources.resourceData,
    messageResults: query.messageResults,
    outputResults: query.outputResults,
    recentList: recent.recentList,
    resultsRef,
    searchInput
  })
  const navigation = useKeyboardNavigation({
    activeIndex,
    modalRef,
    resultsRef,
    matchedActions: results.matchedActions,
    quickText: query.quickText,
    quickFinding: query.quickFinding,
    openQuickTarget: query.openQuickTarget,
    rememberAction: recent.rememberAction,
    close,
    pendingAction
  })

  watch(
    () => props.visible,
    (newVal) => {
      if (newVal) {
        previousFocus = document.activeElement
        recent.refreshRecent()
        sources.refreshCommandSources()
        nextTick(() => {
          searchInput.value?.focus()
        })
      } else {
        query.resetQueryState()
        activeIndex.value = 0
        pendingAction.value = null
        results.activeCategory.value = 'all'
        previousFocus?.focus?.()
        previousFocus = null
      }
    }
  )

  watch(query.searchQuery, (value) => {
    activeIndex.value = 0
    pendingAction.value = null
    query.scheduleMessageSearch(value)
    query.scheduleOutputSearch(value)
    nextTick(() => {
      if (resultsRef.value) resultsRef.value.scrollTop = 0
    })
  })

  return {
    ACTION_GROUP_LABELS: results.ACTION_GROUP_LABELS,
    QUICK_KIND_LABELS,
    searchQuery: query.searchQuery,
    searchInput,
    modalRef,
    resultsRef,
    activeIndex,
    pendingAction,
    quickCopied: query.quickCopied,
    quickFinding: query.quickFinding,
    quickDetails: query.quickDetails,
    quickPreview: query.quickPreview,
    quickTargetName: query.quickTargetName,
    messageSearching: query.messageSearching,
    recentTools: recent.recentTools,
    activeCategory: results.activeCategory,
    categoryTabs: results.categoryTabs,
    groupedActions: results.groupedActions,
    matchedActions: results.matchedActions,
    resultsTitle: results.resultsTitle,
    close,
    onInput: query.onInput,
    onPaste: query.onPaste,
    dismissQuick: query.dismissQuick,
    openQuickTarget: query.openQuickTarget,
    copyQuick: query.copyQuick,
    selectTool: recent.selectTool,
    setCategory: results.setCategory,
    showGroupTitle: results.showGroupTitle,
    showKindBadge: results.showKindBadge,
    navigateDown: navigation.navigateDown,
    navigateUp: navigation.navigateUp,
    selectCurrent: navigation.selectCurrent,
    selectEntry: navigation.selectEntry,
    confirmPending: navigation.confirmPending,
    cancelPending: navigation.cancelPending,
    onOverlayKeydown: navigation.onOverlayKeydown
  }
}
