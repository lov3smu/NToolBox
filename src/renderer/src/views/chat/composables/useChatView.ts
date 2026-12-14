import { computed, inject, nextTick, onActivated, onDeactivated, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { openSettings as openSettingsWindow, workspaceOpen as openWorkspacePath } from '@/ipc'
import {
  SPLIT_SECONDARY_KEY,
  useChatSessions,
  useChatStream,
  useChatUsage,
  useConfig,
  useSendReceiver,
  useToast
} from '@/composables'
import { copyToClipboard } from '@/utils/clipboard'
import { SEND_DEFAULT_CHANNEL } from '@shared/sendTo'
import { useChatProviders } from './useChatProviders'
import { useChatComposer } from './useChatComposer'
import { useChatMessageList } from './useChatMessageList'
import { useChatContextPanel } from './useChatContextPanel'
import { useChatWorkspace } from './useChatWorkspace'
import { useChatRail } from './useChatRail'

const CHAT_VIEW_TABS = ['chat', 'tasks', 'traces', 'cost', 'memory']

// Chat 视图编排：按单向依赖顺序组装会话/流/输入/侧栏/上下文面板，并注册路由、快捷键与生命周期
export function useChatView() {
  const { config } = useConfig()
  const route = useRoute()
  const router = useRouter()
  const splitSecondary = inject(SPLIT_SECONDARY_KEY, null)
  const { showSuccess, showError } = useToast()
  const chatVisible = ref(true)
  let disposed = false

  const providersApi = useChatProviders({
    config,
    getCurrentSession: () => sessionsApi.currentSession.value,
    persistCurrentSession: (session) => {
      void sessionsApi.saveSessions(session.id)
    },
    showError,
    showSuccess
  })

  const composerApi = useChatComposer({
    config,
    hasCurrentApiKey: providersApi.hasCurrentApiKey,
    modelSupportsImage: providersApi.modelSupportsImage,
    selectedModelInfo: providersApi.selectedModelInfo,
    getLoading: () => streamApi.loading.value,
    getCurrentMessages: () => messageListApi.currentMessages.value,
    generateId: () => sessionsApi.generateId(),
    scheduleDraftSave: () => sessionsApi.scheduleDraftSave(),
    sendMessage: (payload) => streamApi.sendMessage(payload),
    showError
  })

  const messageListApi = useChatMessageList({
    getCurrentSession: () => sessionsApi.currentSession.value,
    getSessions: () => sessionsApi.sessions.value,
    workspaceLabel: (value) => workspaceApi.workspaceLabel(value),
    scheduleScrollSave: () => sessionsApi.scheduleScrollSave(),
    showSuccess,
    showError
  })

  const sessionsApi = useChatSessions({
    inputText: composerApi.inputText,
    attachments: composerApi.attachments,
    cancelEditMessage: composerApi.cancelEditMessage,
    messagesContainer: messageListApi.messagesContainer,
    atBottom: messageListApi.atBottom,
    selectedProvider: providersApi.selectedProvider,
    selectedModel: providersApi.selectedModel,
    applyProviderModels: providersApi.applyProviderModels,
    resizeInput: composerApi.resizeInput,
    openMemoryPage: () => streamApi.switchChatTab('memory'),
    copyToClipboard,
    openWorkspacePath,
    showSuccess,
    showError
  })

  watch(sessionsApi.currentSessionId, () => {
    if (composerApi.editingMessageIndex.value !== null) composerApi.editingMessageIndex.value = null
  })

  watch(
    () => messageListApi.questions.value.length,
    () => {
      nextTick(() => {
        const el = messageListApi.questionList.value
        if (el) el.scrollTop = el.scrollHeight
      })
    }
  )

  const contextApi = useChatContextPanel({
    currentSession: sessionsApi.currentSession,
    sessions: sessionsApi.sessions,
    contextPanelOpen: sessionsApi.contextPanelOpen,
    persistViewState: sessionsApi.persistViewState,
    showError
  })

  const workspaceApi = useChatWorkspace({
    sessions: sessionsApi.sessions,
    currentSession: sessionsApi.currentSession,
    currentSessionId: sessionsApi.currentSessionId,
    saveSessions: sessionsApi.saveSessions,
    createNewChat: sessionsApi.createNewChat,
    selectSession: sessionsApi.selectSession,
    viewState: sessionsApi.viewState,
    persistViewState: sessionsApi.persistViewState,
    applyDraft: sessionsApi.applyDraft,
    showArchived: sessionsApi.showArchived,
    collapsedGroups: sessionsApi.collapsedGroups,
    getFilteredSessions: () => railApi.filteredSessions.value,
    forgetWorkspaceContext: contextApi.forgetWorkspaceContext,
    showSuccess,
    showError
  })

  const railApi = useChatRail({
    sessions: sessionsApi.sessions,
    currentSessionId: sessionsApi.currentSessionId,
    sessionSearch: sessionsApi.sessionSearch,
    showArchived: sessionsApi.showArchived,
    sessionMenu: sessionsApi.sessionMenu,
    collapsedGroups: sessionsApi.collapsedGroups,
    viewState: sessionsApi.viewState,
    persistViewState: sessionsApi.persistViewState,
    openGroupForSession: sessionsApi.openGroupForSession,
    pendingStream: sessionsApi.pendingStream,
    pendingApprovals: messageListApi.pendingApprovals,
    workspaceMeta: workspaceApi.workspaceMeta,
    workspaceName: workspaceApi.workspaceName,
    closeWorkspaceMenu: workspaceApi.closeWorkspaceMenu,
    router
  })

  const usageApi = useChatUsage({
    currentSession: sessionsApi.currentSession,
    selectedModelInfo: providersApi.selectedModelInfo
  })

  const streamApi = useChatStream({
    sessions: sessionsApi.sessions,
    currentSessionId: sessionsApi.currentSessionId,
    currentSession: sessionsApi.currentSession,
    inputText: composerApi.inputText,
    editingMessageIndex: composerApi.editingMessageIndex,
    attachments: composerApi.attachments,
    hasCurrentApiKey: providersApi.hasCurrentApiKey,
    currentProvider: providersApi.currentProvider,
    selectedProvider: providersApi.selectedProvider,
    selectedModel: providersApi.selectedModel,
    modelSupportsThinking: providersApi.modelSupportsThinking,
    thinkingMode: providersApi.thinkingMode,
    approvalMode: providersApi.approvalMode,
    compressThreshold: providersApi.compressThreshold,
    compressKeepRecent: providersApi.compressKeepRecent,
    contextPanelOpen: sessionsApi.contextPanelOpen,
    contextWindowSize: usageApi.contextWindowSize,
    pendingStream: sessionsApi.pendingStream,
    persistPendingStream: sessionsApi.persistPendingStream,
    saveSessions: sessionsApi.saveSessions,
    ensureSessionMessages: sessionsApi.ensureSessionMessages,
    markStreamInterrupted: sessionsApi.markStreamInterrupted,
    clearDraft: sessionsApi.clearDraft,
    createNewChat: sessionsApi.createNewChat,
    finishMessageTiming: sessionsApi.finishMessageTiming,
    scrollToBottom: messageListApi.scrollToBottom,
    followBottom: messageListApi.followBottom,
    refreshWorkspaceInfo: workspaceApi.refreshWorkspaceInfo,
    refreshRunStats: railApi.refreshRunStats,
    resizeInput: composerApi.resizeInput,
    showSuccess,
    showError,
    toggleContextPanel: contextApi.toggleContextPanel,
    chatVisible
  })

  const runNearLimit = computed(() => {
    const timeoutMs = Number(streamApi.runDeadline.value?.timeoutMs) || 0
    return timeoutMs > 0 && streamApi.runElapsedMs.value >= timeoutMs * 0.8
  })
  const runPhase = streamApi.runPhase

  function formatRunClock(ms) {
    const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000))
    const minutes = Math.floor(total / 60)
    const seconds = total % 60
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  }

  function handleContinue(message) {
    const steps = Array.isArray(message?.summary?.remainingSteps) ? message.summary.remainingSteps : []
    void streamApi.continueRun(steps)
  }

  async function loadEarlierMessages() {
    const session = sessionsApi.currentSession.value
    if (!session) return
    const loaded = await sessionsApi.loadOlderMessages(session)
    if (!loaded || disposed) return
    await nextTick()
    if (disposed) return
    messageListApi.messageListRef.value?.revealEarlier?.()
  }

  function openRunSettings() {
    openSettingsWindow('assistant')
  }

  function onChatTabKeydown(event) {
    const tabs = [...event.currentTarget.querySelectorAll('[role="tab"]')]
    const current = CHAT_VIEW_TABS.indexOf(streamApi.chatTab.value)
    let next = current
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (current + 1) % CHAT_VIEW_TABS.length
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp')
      next = (current - 1 + CHAT_VIEW_TABS.length) % CHAT_VIEW_TABS.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = CHAT_VIEW_TABS.length - 1
    else return
    event.preventDefault()
    streamApi.switchChatTab(CHAT_VIEW_TABS[next])
    nextTick(() => tabs[next]?.focus())
  }

  function consumeRouteState() {
    if (splitSecondary || route.path !== '/chat') return
    const query = { ...route.query }
    const tab = typeof query.tab === 'string' ? query.tab : ''
    const id = typeof query.session === 'string' ? query.session : ''
    const prompt = typeof query.prompt === 'string' ? query.prompt : ''
    const keyword = typeof query.search === 'string' ? query.search : ''
    if (tab) {
      streamApi.switchChatTab(tab)
      delete query.tab
    }
    if (id) {
      if (sessionsApi.sessions.value.some((session) => session.id === id)) sessionsApi.selectSession(id)
      delete query.session
    }
    if (prompt) {
      composerApi.inputText.value = prompt
      delete query.prompt
      nextTick(() => {
        composerApi.inputRef.value?.focus()
        composerApi.resizeInput()
      })
    }
    if (keyword) {
      sessionsApi.sessionSearch.value = keyword
      if (!sessionsApi.sessionSearchOpen.value) sessionsApi.toggleSessionSearch()
      delete query.search
    }
    if (tab || id || prompt || keyword) router.replace({ path: route.path, query })
  }

  const MENU_CONTAINMENT_SELECTORS = [
    '.setting-combo',
    '.setting-combo-panel',
    '.plus-wrap',
    '.model-picker-wrap',
    '.model-menu',
    '.plus-menu',
    '.rail-more-wrap',
    '.rail-more-menu',
    '.session-menu',
    '.workspace-menu',
    '.usage-pop',
    '.stat-chip'
  ]

  function eventInsideMenu(event) {
    const target = event?.target
    if (!target || typeof target.closest !== 'function') return false
    return MENU_CONTAINMENT_SELECTORS.some((selector) => target.closest(selector))
  }

  function handleOutsideClick(event?) {
    if (event && eventInsideMenu(event)) return
    composerApi.closePlusMenu()
    providersApi.closeModelMenu()
    sessionsApi.railMoreOpen.value = false
    sessionsApi.sessionMenu.value = null
    workspaceApi.workspaceMenu.value = null
    usageApi.usageDetail.value = ''
  }

  function handleGlobalKeydown(event) {
    if (event.key !== 'Escape') return
    if (sessionsApi.deleteTarget.value) {
      sessionsApi.deleteTarget.value = null
      return
    }
    if (workspaceApi.workspaceDeleteTarget.value) {
      workspaceApi.workspaceDeleteTarget.value = null
      return
    }
    if (sessionsApi.editingSessionId.value) return
    if (
      !composerApi.attachMenuOpen.value &&
      !composerApi.commandMenuOpen.value &&
      !providersApi.modelMenuOpen.value &&
      !sessionsApi.railMoreOpen.value &&
      !sessionsApi.sessionMenu.value &&
      !workspaceApi.workspaceMenu.value &&
      !usageApi.usageDetail.value
    ) {
      if (streamApi.sessionLoading.value && streamApi.currentRequestId.value && !event.isComposing) {
        event.preventDefault()
        streamApi.stopResponse()
      }
      return
    }
    handleOutsideClick()
  }

  let chatActive = true
  function syncChatVisible() {
    chatVisible.value = chatActive && document.visibilityState === 'visible'
  }

  // KeepAlive 下 onMounted 只执行一次，用幂等的绑定/解绑避免重复注册 document 监听
  let documentListenersBound = false
  function bindDocumentListeners() {
    if (documentListenersBound) return
    documentListenersBound = true
    document.addEventListener('click', handleOutsideClick)
    document.addEventListener('keydown', handleGlobalKeydown)
    document.addEventListener('visibilitychange', syncChatVisible)
    if (workspaceApi.workspaceDialogOpen.value) window.addEventListener('keydown', workspaceApi.onWorkspaceDialogKey)
  }

  function unbindDocumentListeners() {
    if (!documentListenersBound) return
    documentListenersBound = false
    document.removeEventListener('click', handleOutsideClick)
    document.removeEventListener('keydown', handleGlobalKeydown)
    document.removeEventListener('visibilitychange', syncChatVisible)
    window.removeEventListener('keydown', workspaceApi.onWorkspaceDialogKey)
  }

  if (!splitSecondary) {
    useSendReceiver(
      '/chat',
      ref(true),
      (resource) => {
        composerApi.inputText.value = resource.text
        nextTick(() => {
          composerApi.inputRef.value?.focus()
          composerApi.resizeInput()
        })
      },
      SEND_DEFAULT_CHANNEL,
      () => route.path === '/chat'
    )
    useSendReceiver(
      '/chat',
      ref(true),
      (resource) => {
        void composerApi.receiveSendImage(resource)
      },
      'image',
      () => route.path === '/chat'
    )
  }

  onMounted(async () => {
    sessionsApi.suppressAutoScroll.value = true
    sessionsApi.loadViewState()
    await sessionsApi.loadSessions()
    if (disposed) return
    workspaceApi.loadWorkspaceMeta()
    contextApi.loadContextState()
    await sessionsApi.recoverStreamState()
    if (disposed) return
    workspaceApi.refreshWorkspaceInfo()
    railApi.refreshRunStats()
    sessionsApi.applyDraft(sessionsApi.currentSessionId.value)
    consumeRouteState()
    providersApi.loadProviders()
    if (chatActive) bindDocumentListeners()
    syncChatVisible()
    await nextTick()
    if (disposed) return
    await sessionsApi.restoreScroll()
    if (disposed) return
    sessionsApi.suppressAutoScroll.value = false
    composerApi.resizeInput()
    streamApi.resumePendingStream()
  })

  watch(
    () => [route.query.tab, route.query.session, route.query.prompt, route.query.search],
    () => consumeRouteState()
  )

  onActivated(() => {
    if (disposed) return
    chatActive = true
    bindDocumentListeners()
    syncChatVisible()
    sessionsApi.restoreScroll()
    workspaceApi.refreshWorkspaceInfo()
    railApi.refreshRunStats()
  })

  onDeactivated(() => {
    chatActive = false
    syncChatVisible()
    handleOutsideClick()
    unbindDocumentListeners()
  })

  onUnmounted(() => {
    disposed = true
    sessionsApi.saveDraft()
    sessionsApi.saveScroll()
    if (streamApi.currentRequestId.value) sessionsApi.saveSessions(sessionsApi.currentSessionId.value)
    unbindDocumentListeners()
  })

  watch(
    () => {
      const list = messageListApi.currentMessages.value
      const last = list[list.length - 1]
      return [list.length, last?.content?.length || 0, last?.thinking?.length || 0, last?.steps?.length || 0]
    },
    () => {
      if (sessionsApi.suppressAutoScroll.value) return
      // 用户上滑查看历史时不再强行跟随；仅当停留在底部或刚发出新提问时跟随
      const list = messageListApi.currentMessages.value
      const last = list[list.length - 1]
      if (last?.role === 'user') {
        messageListApi.scrollToBottom()
      } else {
        messageListApi.followBottom()
      }
    }
  )

  return {
    ...providersApi,
    ...composerApi,
    ...messageListApi,
    ...contextApi,
    ...workspaceApi,
    ...railApi,
    ...sessionsApi,
    ...usageApi,
    ...streamApi,
    loading: streamApi.sessionLoading,
    hasCostData: usageApi.hasCostData,
    router,
    runPhase,
    runNearLimit,
    formatRunClock,
    handleContinue,
    loadEarlierMessages,
    openRunSettings,
    onChatTabKeydown
  }
}
