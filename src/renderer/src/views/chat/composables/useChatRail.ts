import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { t } from '@/i18n'
import { chatSearchMessages, runTraceStats as fetchRunTraceStats } from '@/ipc'
import { syncChatAttention, usePaneResize } from '@/composables'

// 会话列表侧栏：搜索片段、工作区分组、侧栏菜单、运行态与未读统计、宽度拖拽
export function useChatRail({
  sessions,
  currentSessionId,
  sessionSearch,
  showArchived,
  sessionMenu,
  collapsedGroups,
  viewState,
  persistViewState,
  openGroupForSession,
  pendingStream,
  pendingApprovals,
  workspaceMeta,
  workspaceName,
  closeWorkspaceMenu,
  router
}) {
  const runStats = ref({ total: 0, byWorkspace: {} })
  const searchSnippets = ref<Record<string, any>>({})
  let searchTimer = null
  let searchSeq = 0
  let groupsInitialized = false
  let disposed = false

  const {
    size: chatSidebarWidth,
    resizing: chatSidebarResizing,
    startResize: startChatSidebarResize,
    onKeydown: onChatSidebarKeydown
  } = usePaneResize({
    key: 'chatSidebarWidth',
    initial: 240,
    min: 224,
    max: () => Math.min(460, Math.max(240, window.innerWidth - 520))
  })

  watch(sessionSearch, (value) => {
    if (disposed) return
    const keyword = String(value || '').trim()
    clearTimeout(searchTimer)
    if (!keyword) {
      searchSnippets.value = {}
      return
    }
    searchTimer = setTimeout(async () => {
      const seq = ++searchSeq
      try {
        const result = await chatSearchMessages({ keyword, limit: 20 })
        if (disposed || seq !== searchSeq) return
        const map: any = {}
        for (const item of result?.items || []) {
          if (item?.sessionId) map[item.sessionId] = item.snippet || ''
        }
        searchSnippets.value = map
      } catch {
        if (!disposed && seq === searchSeq) searchSnippets.value = {}
      }
    }, 250)
  })

  const filteredSessions = computed(() => {
    const keyword = sessionSearch.value.trim().toLowerCase()
    const list = showArchived.value
      ? sessions.value
      : sessions.value.filter((session) => {
          if (session.archived) return false
          return !(session.workspace && workspaceMeta.value[session.workspace]?.archived)
        })
    if (!keyword) return list
    return list.filter((session) => {
      if (Object.hasOwn(searchSnippets.value, session.id)) return true
      const title = String(session.title || '').toLowerCase()
      const workspace = String(session.workspace || '').toLowerCase()
      return title.includes(keyword) || workspace.includes(keyword)
    })
  })

  function isSessionActive(session) {
    if (Array.isArray(pendingStream.value) && pendingStream.value.some((entry) => entry?.sessionId === session.id)) {
      return true
    }
    return (session.messages || []).some((message) => message.isStreaming)
  }

  const workspaceGroups = computed(() => {
    const groups = new Map()
    for (const session of filteredSessions.value) {
      const workspace = typeof session.workspace === 'string' ? session.workspace : ''
      const key = workspace || '__none__'
      if (!groups.has(key)) {
        groups.set(key, { key, path: workspace, sessions: [] })
      }
      groups.get(key).sessions.push({
        ...session,
        active: isSessionActive(session),
        searchSnippet: searchSnippets.value[session.id] || ''
      })
    }
    const keyword = sessionSearch.value.trim().toLowerCase()
    if (!keyword) {
      for (const path of Object.keys(workspaceMeta.value)) {
        if (!path || groups.has(path)) continue
        if (!showArchived.value && workspaceMeta.value[path]?.archived) continue
        groups.set(path, { key: path, path, sessions: [] })
      }
    }
    for (const group of groups.values()) {
      const meta = group.path ? workspaceMeta.value[group.path] : null
      group.label = meta?.name || (group.path ? workspaceName(group.path) : t('未指定工作区'))
      group.description = meta?.description || ''
      group.icon = meta?.icon || ''
      group.color = meta?.color || ''
      group.hasMeta = Boolean(meta)
      group.pinned = meta?.pinned === true
      group.archived = meta?.archived === true
      group.activeCount = group.sessions.filter((session) => isSessionActive(session)).length
      group.unreadCount = group.sessions.filter((session) => session.unread === true).length
      group.taskCount = group.path ? runStats.value.byWorkspace[group.path] || 0 : 0
      const sessionTimes = group.sessions.map((session) => Number(session.createdAt) || 0).filter(Boolean)
      group.createdAt = Number(meta?.createdAt) || (sessionTimes.length ? Math.min(...sessionTimes) : 0)
      group.sessions.sort((a, b) => Number(b.pinned === true) - Number(a.pinned === true))
    }
    return [...groups.values()].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
      if (!a.path !== !b.path) return a.path ? 1 : -1
      return b.createdAt - a.createdAt
    })
  })

  const chatRunning = computed(() => sessions.value.some((session) => isSessionActive(session)))
  const chatUnreadCount = computed(() => sessions.value.filter((session) => session.unread === true).length)

  watch(
    () => [chatRunning.value, pendingApprovals.value.length, chatUnreadCount.value],
    ([running, approvals, unread]) => syncChatAttention({ running, approvals, unread }),
    { immediate: true }
  )

  function formatTime(timestamp) {
    if (!timestamp) return ''
    const date = new Date(timestamp)
    const now = new Date()
    const diff = now.getTime() - date.getTime()
    if (diff < 60000) return t('刚刚')
    if (diff < 3600000) return t('{count}分钟前', { count: Math.floor(diff / 60000) })
    if (diff < 86400000) return t('{count}小时前', { count: Math.floor(diff / 3600000) })
    return date.toLocaleDateString()
  }

  function openKnowledgePage() {
    router.push('/memory')
  }

  async function refreshRunStats() {
    const data = await fetchRunTraceStats()
    if (!data || typeof data !== 'object') return
    runStats.value = {
      total: Number(data.total) || 0,
      byWorkspace: data.byWorkspace && typeof data.byWorkspace === 'object' ? data.byWorkspace : {}
    }
  }

  function closeRailMenus() {
    sessionMenu.value = null
    closeWorkspaceMenu()
  }

  watch(showArchived, () => {
    persistViewState()
  })

  watch(
    collapsedGroups,
    () => {
      persistViewState()
    },
    { deep: true }
  )

  watch(currentSessionId, (id) => {
    if (!groupsInitialized) {
      groupsInitialized = true
      const session = sessions.value.find((item) => item.id === id)
      const activeKey = session?.workspace || '__none__'
      const saved = viewState.value.collapsedGroups || {}
      const next: any = {}
      for (const item of sessions.value) {
        const key = item.workspace || '__none__'
        if (!(key in next)) next[key] = key in saved ? saved[key] === true : key !== activeKey
      }
      collapsedGroups.value = next
    } else {
      openGroupForSession(id)
    }
    if (id) {
      viewState.value.activeSessionId = id
      persistViewState()
    }
  })

  onBeforeUnmount(() => {
    disposed = true
    clearTimeout(searchTimer)
    searchTimer = null
    searchSeq += 1
  })

  return {
    runStats,
    refreshRunStats,
    filteredSessions,
    isSessionActive,
    workspaceGroups,
    chatRunning,
    chatUnreadCount,
    formatTime,
    openKnowledgePage,
    closeRailMenus,
    chatSidebarWidth,
    chatSidebarResizing,
    startChatSidebarResize,
    onChatSidebarKeydown
  }
}
