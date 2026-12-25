import { ref, computed, watch, nextTick } from 'vue'
import { usePaneResize } from '@/composables'
import { onSettingsTab } from '@/ipc'
import { menuItems, resolveTabId, tabMeta } from '../settingsOptions'

export function createNavigationState({ route, router, flush, getKind }) {
  const activeTab = ref('general')
  const settingsContentRef = ref(null)
  const menuCollapsed = ref(false)
  const {
    size: settingsSidebarWidth,
    resizing: settingsSidebarResizing,
    startResize: startSettingsSidebarResize,
    onKeydown: onSettingsSidebarKeydown
  } = usePaneResize({
    key: 'settingsSidebarWidth',
    initial: 176,
    min: 150,
    max: () => Math.min(360, Math.max(180, window.innerWidth - 620))
  })
  const activeMeta = computed(() => tabMeta[activeTab.value] || { title: '', description: '' })
  const tabHistory = ref<any[]>([])
  const tabForwardHistory = ref<any[]>([])
  const canGoBackTab = computed(() => tabHistory.value.length > 0)
  const canGoForwardTab = computed(() => tabForwardHistory.value.length > 0)

  watch(activeTab, async () => {
    await nextTick()
    const el = settingsContentRef.value
    if (!el || typeof el.animate !== 'function') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    el.animate(
      [
        { opacity: 0, transform: 'translateY(3px)' },
        { opacity: 1, transform: 'none' }
      ],
      { duration: 140, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
    )
  })

  function syncTabQuery() {
    if (!router || route.query.tab === activeTab.value) return
    void router.replace({ query: { ...route.query, tab: activeTab.value } })
  }

  function selectTab(tab) {
    if (tab === activeTab.value) {
      syncTabQuery()
      return
    }
    void flush(false, getKind())
    tabHistory.value.push(activeTab.value)
    tabForwardHistory.value = []
    activeTab.value = tab
    syncTabQuery()
  }

  function goBackTab() {
    if (!tabHistory.value.length) return
    void flush(false, getKind())
    tabForwardHistory.value.push(activeTab.value)
    activeTab.value = tabHistory.value.pop()
    syncTabQuery()
  }

  function goForwardTab() {
    if (!tabForwardHistory.value.length) return
    void flush(false, getKind())
    tabHistory.value.push(activeTab.value)
    activeTab.value = tabForwardHistory.value.pop()
    syncTabQuery()
  }

  watch(
    () => route.query.tab,
    (tabParam) => {
      const resolved = resolveTabId(typeof tabParam === 'string' ? tabParam : '')
      if (!resolved || resolved === activeTab.value || !menuItems.some((item) => item.id === resolved)) return
      void flush(false, getKind())
      tabHistory.value = []
      tabForwardHistory.value = []
      activeTab.value = resolved
    }
  )

  const removeSettingsTabListener = onSettingsTab((tab) => {
    const resolved = resolveTabId(tab)
    if (!menuItems.some((item) => item.id === resolved)) return
    void flush(false, getKind())
    tabHistory.value = []
    tabForwardHistory.value = []
    activeTab.value = resolved
    syncTabQuery()
  })

  function initTabFromQuery() {
    const tabParam = route.query.tab
    const initialTab = resolveTabId(typeof tabParam === 'string' ? tabParam : '')
    if (initialTab && menuItems.some((item) => item.id === initialTab)) {
      activeTab.value = initialTab
    }
  }

  function dispose() {
    removeSettingsTabListener?.()
  }

  return {
    activeMeta,
    activeTab,
    canGoBackTab,
    canGoForwardTab,
    dispose,
    goBackTab,
    goForwardTab,
    initTabFromQuery,
    menuCollapsed,
    onSettingsSidebarKeydown,
    selectTab,
    settingsContentRef,
    settingsSidebarResizing,
    settingsSidebarWidth,
    startSettingsSidebarResize,
    tabForwardHistory,
    tabHistory
  }
}
