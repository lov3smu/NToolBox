import { t } from '@/i18n'
import { normalizeAgentTaskMeta } from '@shared/agentTask'

import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  chatDeleteSession,
  chatExportMarkdown,
  chatImportSessions,
  chatMessagePage,
  chatSaveSession,
  chatSessionMetas,
  onChatSessionsCleared
} from '@/ipc'
import { ensureMessageIds, finalizeContent, normalizeLegacyThinking } from '@/views/chat/chatContent'
import { buildSessionMarkdown } from '@shared/chatMarkdown'
import { RECIPE_LIMITS } from '@shared/recipes'

const VIEW_STATE_KEY = 'chat_view_state'
const PENDING_STREAM_KEY = 'chat_pending_stream'
const DRAFT_SAVE_DELAY = 300
const SCROLL_SAVE_DELAY = 250
const SESSIONS_KEY = 'chat_sessions'
// 与 context-panel.css 中窄屏 overlay 的媒体查询保持一致
const CONTEXT_PANEL_BREAKPOINT = '(max-width: 1100px)'

function emptyViewState() {
  return {
    activeSessionId: '',
    drafts: {},
    scrolls: {},
    contextOpenWide: false,
    contextOpenNarrow: false,
    sidebarCollapsed: false,
    showArchived: false,
    collapsedGroups: {},
    lastWorkspace: ''
  }
}

export function useChatSessions({
  inputText,
  messagesContainer,
  atBottom,
  selectedProvider,
  selectedModel,
  applyProviderModels,
  resizeInput,
  openMemoryPage,
  copyToClipboard,
  openWorkspacePath,
  showSuccess,
  showError
}) {
  const sessions = ref<any[]>([])
  const currentSessionId = ref('')
  const sessionSearch = ref('')
  const sessionSearchOpen = ref(false)
  const sessionSearchInput = ref(null)
  const workspaceSectionOpen = ref(true)
  const showArchived = ref(false)
  const sessionMenu = ref(null)
  const deleteTarget = ref(null)
  const railMoreOpen = ref(false)
  const collapsedGroups = ref<Record<string, any>>({})
  const chatSidebarCollapsed = ref(false)
  const contextPanelOpen = ref(false)
  const narrowContextQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(CONTEXT_PANEL_BREAKPOINT)
      : null

  function isNarrowContextViewport() {
    return Boolean(narrowContextQuery?.matches)
  }

  function applyStoredContextPanel() {
    contextPanelOpen.value = isNarrowContextViewport()
      ? viewState.value.contextOpenNarrow
      : viewState.value.contextOpenWide
  }

  function handleContextBreakpointChange() {
    applyStoredContextPanel()
  }

  onMounted(() => narrowContextQuery?.addEventListener('change', handleContextBreakpointChange))
  onUnmounted(() => narrowContextQuery?.removeEventListener('change', handleContextBreakpointChange))
  const editingSessionId = ref('')
  const editingTitle = ref('')
  const pendingStream = ref(null)
  const suppressAutoScroll = ref(false)
  const messagesLoading = ref(false)

  const viewState = ref(emptyViewState())
  let draftTimer = null
  let scrollTimer = null

  const removeSessionsCleared = onChatSessionsCleared?.((sessionId) => {
    const id = String(sessionId || '')
    if (!id) return
    const session = sessions.value.find((item) => item.id === id)
    if (!session) return
    session.messages = []
    session.messagesLoaded = true
    delete session.usage
    delete session.contextUsage
    delete session.context
    if (pendingStream.value?.sessionId === id) pendingStream.value = null
  })
  onUnmounted(() => removeSessionsCleared?.())

  const currentSession = computed(() => sessions.value.find((s) => s.id === currentSessionId.value))
  const menuSession = computed(() => sessions.value.find((s) => s.id === sessionMenu.value?.id) || null)

  function loadViewState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(VIEW_STATE_KEY))
      if (parsed && typeof parsed === 'object') {
        viewState.value = {
          activeSessionId: typeof parsed.activeSessionId === 'string' ? parsed.activeSessionId : '',
          drafts: parsed.drafts && typeof parsed.drafts === 'object' ? parsed.drafts : {},
          scrolls: parsed.scrolls && typeof parsed.scrolls === 'object' ? parsed.scrolls : {},
          contextOpenWide: parsed.contextOpenWide === true,
          contextOpenNarrow: parsed.contextOpenNarrow === true,
          sidebarCollapsed: parsed.sidebarCollapsed === true,
          showArchived: parsed.showArchived === true,
          collapsedGroups:
            parsed.collapsedGroups && typeof parsed.collapsedGroups === 'object' ? parsed.collapsedGroups : {},
          lastWorkspace: typeof parsed.lastWorkspace === 'string' ? parsed.lastWorkspace : ''
        }
      }
    } catch {
      viewState.value = emptyViewState()
    }
    applyStoredContextPanel()
    chatSidebarCollapsed.value = viewState.value.sidebarCollapsed === true
    showArchived.value = viewState.value.showArchived === true
    collapsedGroups.value = { ...viewState.value.collapsedGroups }
  }

  function persistViewState() {
    try {
      if (isNarrowContextViewport()) viewState.value.contextOpenNarrow = contextPanelOpen.value
      else viewState.value.contextOpenWide = contextPanelOpen.value
      viewState.value.sidebarCollapsed = chatSidebarCollapsed.value
      viewState.value.showArchived = showArchived.value
      viewState.value.collapsedGroups = { ...collapsedGroups.value }
      const workspace = currentSession.value?.workspace
      if (typeof workspace === 'string' && workspace) viewState.value.lastWorkspace = workspace
      localStorage.setItem(VIEW_STATE_KEY, JSON.stringify(viewState.value))
    } catch {
      // 本地存储不可用时仅保留当前会话内的状态
    }
  }

  function saveDraft() {
    const id = currentSessionId.value
    if (!id) return
    const text = inputText.value
    if (text) viewState.value.drafts[id] = text
    else delete viewState.value.drafts[id]
    persistViewState()
  }

  function scheduleDraftSave() {
    if (draftTimer) clearTimeout(draftTimer)
    draftTimer = setTimeout(() => {
      draftTimer = null
      saveDraft()
    }, DRAFT_SAVE_DELAY)
  }

  function applyDraft(id) {
    inputText.value = (id && viewState.value.drafts[id]) || ''
    nextTick(resizeInput)
  }

  function saveScroll() {
    const container = messagesContainer.value
    const id = currentSessionId.value
    if (!container || !id) return
    if (atBottom.value) delete viewState.value.scrolls[id]
    else viewState.value.scrolls[id] = Math.round(container.scrollTop)
    persistViewState()
  }

  function scheduleScrollSave() {
    if (scrollTimer) clearTimeout(scrollTimer)
    scrollTimer = setTimeout(() => {
      scrollTimer = null
      saveScroll()
    }, SCROLL_SAVE_DELAY)
  }

  function restoreScroll() {
    nextTick(() => {
      const container = messagesContainer.value
      if (!container) return
      const saved = viewState.value.scrolls[currentSessionId.value]
      if (typeof saved === 'number') {
        container.scrollTop = Math.min(saved, container.scrollHeight)
        atBottom.value = container.scrollHeight - container.scrollTop - container.clientHeight < 32
      } else {
        container.scrollTop = container.scrollHeight
        atBottom.value = true
      }
    })
  }

  function loadPendingStream() {
    try {
      const parsed = JSON.parse(localStorage.getItem(PENDING_STREAM_KEY))
      if (parsed && typeof parsed.requestId === 'string' && typeof parsed.sessionId === 'string') {
        pendingStream.value = parsed
      }
    } catch {
      pendingStream.value = null
    }
  }

  function persistPendingStream(value) {
    pendingStream.value = value
    try {
      if (value) localStorage.setItem(PENDING_STREAM_KEY, JSON.stringify(value))
      else localStorage.removeItem(PENDING_STREAM_KEY)
    } catch {
      // 本地存储不可用时只影响跨页面恢复
    }
  }

  function loadSessionMessages(session) {
    if (!session || session.messagesLoaded) return Promise.resolve()
    if (session.messagesPromise) return session.messagesPromise
    session.messagesLoading = true
    if (session.id === currentSessionId.value) messagesLoading.value = true
    session.messagesPromise = (async () => {
      try {
        const messages: any[] = []
        let beforeSeq
        for (let page = 0; page < 200; page += 1) {
          const result = await chatMessagePage({ sessionId: session.id, limit: 200, beforeSeq })
          const items = Array.isArray(result?.items) ? result.items : []
          const older = items.map((item) => item.message).filter((message) => message && typeof message === 'object')
          messages.unshift(...older)
          if (!result?.hasMore || !Number.isFinite(Number(result?.nextBeforeSeq))) break
          beforeSeq = result.nextBeforeSeq
        }
        ensureMessageIds(messages)
        for (const message of messages) normalizeLegacyThinking(message)
        session.messages = messages
        session.messagesLoaded = true
      } catch {
        showError(t('会话消息加载失败，请重新打开会话'))
      } finally {
        session.messagesLoading = false
        delete session.messagesPromise
        if (session.id === currentSessionId.value) messagesLoading.value = false
      }
    })()
    return session.messagesPromise
  }

  function ensureSessionMessages(session) {
    if (!session || session.messagesLoaded) return Promise.resolve(true)
    return loadSessionMessages(session).then(() => session.messagesLoaded === true)
  }

  async function loadSessions() {
    try {
      const saved = localStorage.getItem(SESSIONS_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length) await chatImportSessions(parsed)
        localStorage.removeItem(SESSIONS_KEY)
      }
    } catch {
      // 旧版本数据损坏时忽略，避免阻塞启动
    }
    const loaded = await chatSessionMetas()
    sessions.value = (Array.isArray(loaded) ? loaded : []).map((session) => ({
      ...session,
      messages: [],
      messagesLoaded: false,
      messagesLoading: false
    }))
    for (const session of sessions.value) {
      if (typeof session.workspace !== 'string') session.workspace = ''
    }
    const savedId = viewState.value.activeSessionId
    const active = sessions.value.find((session) => session.id === savedId) || sessions.value[0]
    currentSessionId.value = active?.id || ''
    viewState.value.activeSessionId = currentSessionId.value
    if (active) await loadSessionMessages(active)
  }

  function serializeSession(session, { metaOnly = false } = {}) {
    try {
      const payload = JSON.parse(JSON.stringify(session))
      delete payload.messagesLoading
      if (metaOnly || session.messagesLoaded !== true) delete payload.messages
      return payload
    } catch {
      return null
    }
  }

  async function persistSession(session) {
    const payload = serializeSession(session)
    if (!payload) return false
    try {
      const ok = await chatSaveSession(payload)
      return ok !== false
    } catch {
      return false
    }
  }

  function saveSessions(id = '') {
    const targets = id ? sessions.value.filter((session) => session.id === id) : sessions.value.slice()
    if (targets.length === 0) return Promise.resolve(true)
    return Promise.all(targets.map((session) => persistSession(session))).then((results) => {
      const ok = results.every(Boolean)
      if (!ok) showError(t('会话保存失败，请稍后重试'))
      return ok
    })
  }

  function deleteSessions(ids) {
    for (const id of ids) {
      chatDeleteSession(id).catch(() => {
        showError(t('会话删除失败，请稍后重试'))
      })
    }
  }

  function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2)
  }

  function collapseChatSidebar() {
    chatSidebarCollapsed.value = true
    persistViewState()
  }

  function expandChatSidebar() {
    chatSidebarCollapsed.value = false
    persistViewState()
  }

  function toggleSessionSearch() {
    sessionSearchOpen.value = !sessionSearchOpen.value
    if (sessionSearchOpen.value) nextTick(() => sessionSearchInput.value?.focus())
  }

  function isGroupOpen(key) {
    return collapsedGroups.value[key] !== true
  }

  function toggleGroup(key) {
    collapsedGroups.value = { ...collapsedGroups.value, [key]: isGroupOpen(key) }
  }

  function openGroupForSession(id) {
    const session = sessions.value.find((item) => item.id === id)
    if (!session) return
    const key = session.workspace || '__none__'
    if (collapsedGroups.value[key]) {
      collapsedGroups.value = { ...collapsedGroups.value, [key]: false }
    }
  }

  function toggleSessionMenu(id, event) {
    event.stopPropagation()
    if (sessionMenu.value?.id === id) {
      sessionMenu.value = null
      return
    }
    const rect = event.currentTarget.getBoundingClientRect()
    const menuWidth = 190
    const menuHeight = 340
    const x = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8))
    const y =
      rect.bottom + menuHeight + 8 <= window.innerHeight ? rect.bottom + 4 : Math.max(8, rect.top - menuHeight - 4)
    sessionMenu.value = { id, x, y }
  }

  function handleSessionAction(action) {
    const id = sessionMenu.value?.id
    if (!id) return
    sessionMenu.value = null
    if (action === 'pin') togglePinSession(id)
    else if (action === 'rename') {
      startEditTitle(id, sessions.value.find((session) => session.id === id)?.title)
    } else if (action === 'fork') forkSession(id)
    else if (action === 'copyId') copySessionId(id)
    else if (action === 'reveal') revealSessionWorkspace(id)
    else if (action === 'archive') toggleArchiveSession(id)
    else if (action === 'export') exportSessionMarkdown(id)
    else if (action === 'recipe') sinkSessionToRecipe(id)
    else if (action === 'delete') requestDeleteSession(id)
  }

  async function sinkSessionToRecipe(id) {
    const session = sessions.value.find((item) => item.id === id)
    if (!session) return
    await ensureSessionMessages(session)
    const messages = Array.isArray(session.messages) ? session.messages : []
    const lastUser = [...messages]
      .reverse()
      .find((message) => message.role === 'user' && typeof message.content === 'string' && message.content.trim())
    const prompt = String(lastUser?.content || '')
      .trim()
      .slice(0, RECIPE_LIMITS.promptLength)
    if (!prompt) {
      showError(t('当前会话没有可沉淀的用户指令'))
      return
    }
    const draft = {
      name: String(session.title || t('未命名 Recipe')).slice(0, RECIPE_LIMITS.nameLength),
      steps: [{ type: 'ai', prompt }],
      input: ''
    }
    try {
      sessionStorage.setItem('ntb_recipe_draft', JSON.stringify(draft))
    } catch {
      showError(t('生成 Recipe 草稿失败'))
      return
    }
    window.location.hash = '#/recipes'
  }

  async function exportSessionMarkdown(id) {
    const session = sessions.value.find((item) => item.id === id)
    if (!session) return
    await ensureSessionMessages(session)
    const markdown = buildSessionMarkdown(session)
    const result = await chatExportMarkdown({ markdown, fileName: session.title || 'chat' })
    if (!result || result.canceled) return
    if (result.success) showSuccess(t('已导出会话'))
    else showError(result?.error || t('导出失败'))
  }

  function togglePinSession(id) {
    const session = sessions.value.find((item) => item.id === id)
    if (!session) return
    session.pinned = !session.pinned
    saveSessions(id)
    showSuccess(t(session.pinned ? '会话已置顶' : '已取消置顶'))
  }

  async function forkSession(id) {
    const session = sessions.value.find((item) => item.id === id)
    if (!session) return
    saveDraft()
    saveScroll()
    await ensureSessionMessages(session)
    const messages = JSON.parse(JSON.stringify(session.messages || []))
    for (const message of messages) message.isStreaming = false
    const fork: Record<string, any> = {
      id: generateId(),
      title: t('{p0} · 分叉', { p0: session.title || t('新会话') }),
      messages,
      messagesLoaded: true,
      workspace: session.workspace || '',
      provider: session.provider || '',
      model: session.model || '',
      forkedFrom: session.id,
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
    if (session.usage) fork.usage = JSON.parse(JSON.stringify(session.usage))
    if (session.contextUsage) fork.contextUsage = { ...session.contextUsage }
    if (session.context) fork.context = { ...session.context }
    const index = sessions.value.findIndex((item) => item.id === id)
    sessions.value.splice(index + 1, 0, fork)
    saveSessions(fork.id)
    selectSession(fork.id)
    showSuccess(t('已创建分叉会话'))
  }

  async function copySessionId(id) {
    const session = sessions.value.find((item) => item.id === id)
    if (!session) return
    const ok = await copyToClipboard(session.id)
    if (ok) showSuccess(t('已复制 Session ID'))
    else showError(t('复制失败'))
  }

  async function revealSessionWorkspace(id) {
    const session = sessions.value.find((item) => item.id === id)
    if (!session?.workspace) {
      showError(t('当前会话没有关联工作区'))
      return
    }
    const result = await openWorkspacePath(session.workspace, session.workspace)
    if (result && result.success === false) showError(result.error || t('无法打开工作区文件夹'))
  }

  function toggleArchiveSession(id) {
    const session = sessions.value.find((item) => item.id === id)
    if (!session) return
    const archiving = !session.archived
    session.archived = archiving
    session.updatedAt = Date.now()
    if (archiving && currentSessionId.value === id) {
      const next = sessions.value.find((item) => item.id !== id && !item.archived)
      if (next) selectSession(next.id)
      else {
        viewState.value.activeSessionId = ''
        currentSessionId.value = ''
        applyDraft('')
        persistViewState()
      }
    }
    saveSessions(id)
    showSuccess(t(archiving ? '会话已归档' : '已取消归档'))
  }

  function onRailMore(action) {
    railMoreOpen.value = false
    if (action === 'memory') openMemoryPage()
    else if (action === 'archived') showArchived.value = !showArchived.value
  }

  function finishMessageTiming(message) {
    if (!message?.startedAt) return
    message.duration = Math.max(1, Date.now() - message.startedAt)
    delete message.startedAt
  }

  function markStreamInterrupted(message) {
    message.isStreaming = false
    finishMessageTiming(message)
    finalizeContent(message)
    message.stopped = true
    if (!message.notices) message.notices = []
    if (!message.notices.includes(t('生成已中断'))) message.notices.push(t('生成已中断'))
  }

  function recoverStreamState() {
    loadPendingStream()
    const changedSessions: any[] = []
    for (const session of sessions.value) {
      const streamingMessages = (session.messages || []).filter((message) => message.isStreaming)
      if (streamingMessages.length === 0) continue
      const resumable = pendingStream.value && pendingStream.value.sessionId === session.id
      if (resumable) continue
      for (const message of streamingMessages) markStreamInterrupted(message)
      changedSessions.push(session)
    }
    for (const session of changedSessions) saveSessions(session.id)
  }

  function createNewChat(workspace = '') {
    saveDraft()
    saveScroll()
    const newSession = {
      id: generateId(),
      title: '',
      messages: [],
      messagesLoaded: true,
      workspace: typeof workspace === 'string' ? workspace : '',
      provider: selectedProvider.value,
      model: selectedModel.value,
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
    sessions.value.unshift(newSession)
    delete viewState.value.scrolls[newSession.id]
    delete viewState.value.drafts[newSession.id]
    viewState.value.activeSessionId = newSession.id
    currentSessionId.value = newSession.id
    applyDraft(newSession.id)
    saveSessions(newSession.id)
  }

  function updateAgentTask(patch = {}) {
    const session = currentSession.value
    if (!session) return
    const previous = normalizeAgentTaskMeta(session.task)
    const next = normalizeAgentTaskMeta({ ...previous, ...patch, updatedAt: Date.now() })
    const changed = next.goal !== previous.goal || next.status !== previous.status
    if (changed && (previous.goal || previous.status)) {
      next.history = [
        ...previous.history,
        { goal: previous.goal, status: previous.status, updatedAt: previous.updatedAt }
      ].slice(-20)
    }
    session.task = next
    session.updatedAt = Date.now()
    saveSessions(session.id)
  }

  function createTaskFromTemplate(template) {
    if (!template || typeof template !== 'object') return
    createNewChat(currentSession.value?.workspace || '')
    const session = currentSession.value
    if (!session) return
    session.title = String(template.name || template.goal || t('未命名任务')).slice(0, 80)
    session.task = normalizeAgentTaskMeta({
      goal: template.goal,
      status: 'draft',
      updatedAt: Date.now()
    })
    saveSessions(session.id)
  }

  async function selectSession(id) {
    const existing = sessions.value.find((s) => s.id === id)
    if (id === currentSessionId.value) {
      await ensureSessionMessages(existing)
      return
    }
    saveDraft()
    saveScroll()
    viewState.value.activeSessionId = id
    persistViewState()
    suppressAutoScroll.value = true
    currentSessionId.value = id
    applyDraft(id)
    const session = existing
    if (session) {
      if (session.unread) {
        session.unread = false
        saveSessions(id)
      }
      const providerType = session.provider || selectedProvider.value
      if (providerType) {
        selectedProvider.value = providerType
      }
      if (selectedProvider.value) {
        applyProviderModels(selectedProvider.value, session.model || '')
      }
      await ensureSessionMessages(session)
    }
    await nextTick()
    restoreScroll()
    suppressAutoScroll.value = false
  }

  function requestDeleteSession(id) {
    const session = sessions.value.find((item) => item.id === id)
    if (!session) return
    deleteTarget.value = { id: session.id, title: session.title || t('新会话') }
  }

  function confirmDeleteSession() {
    const target = deleteTarget.value
    deleteTarget.value = null
    if (target) deleteSession(target.id)
  }

  function deleteSession(id) {
    const index = sessions.value.findIndex((s) => s.id === id)
    if (index === -1) return
    saveDraft()
    saveScroll()
    sessions.value.splice(index, 1)
    delete viewState.value.drafts[id]
    delete viewState.value.scrolls[id]
    if (currentSessionId.value === id) {
      const nextSession = sessions.value.find((session) => !session.archived) || sessions.value[0]
      viewState.value.activeSessionId = nextSession?.id || ''
      suppressAutoScroll.value = true
      currentSessionId.value = nextSession?.id || ''
      applyDraft(viewState.value.activeSessionId)
      nextTick(() => {
        restoreScroll()
        suppressAutoScroll.value = false
      })
    } else if (currentSessionId.value) {
      viewState.value.activeSessionId = currentSessionId.value
    }
    persistViewState()
    deleteSessions([id])
  }

  function startEditTitle(id, title) {
    editingSessionId.value = id
    editingTitle.value = title || t('新会话')
    nextTick(() => {
      const input = document.querySelector<HTMLInputElement>('.session-edit-input')
      if (input) {
        input.focus()
        input.select()
      }
    })
  }

  function saveEditTitle(id, e) {
    if (e && e.isComposing) return
    if (editingSessionId.value !== id) return
    const session = sessions.value.find((s) => s.id === id)
    if (session && editingTitle.value.trim()) {
      session.title = editingTitle.value.trim()
      session.updatedAt = Date.now()
      saveSessions(id)
    }
    editingSessionId.value = ''
    editingTitle.value = ''
  }

  function cancelEditTitle() {
    editingSessionId.value = ''
    editingTitle.value = ''
  }

  function clearDraft(id) {
    delete viewState.value.drafts[id]
    persistViewState()
  }

  watch(showArchived, persistViewState)
  watch(collapsedGroups, persistViewState, { deep: true })

  onUnmounted(() => {
    if (draftTimer) clearTimeout(draftTimer)
    if (scrollTimer) clearTimeout(scrollTimer)
  })

  return {
    sessions,
    currentSessionId,
    currentSession,
    sessionSearch,
    sessionSearchOpen,
    sessionSearchInput,
    workspaceSectionOpen,
    showArchived,
    sessionMenu,
    menuSession,
    deleteTarget,
    railMoreOpen,
    collapsedGroups,
    chatSidebarCollapsed,
    contextPanelOpen,
    editingSessionId,
    editingTitle,
    pendingStream,
    suppressAutoScroll,
    viewState,
    loadViewState,
    persistViewState,
    loadSessions,
    saveSessions,
    messagesLoading,
    ensureSessionMessages,
    loadPendingStream,
    persistPendingStream,
    saveDraft,
    scheduleDraftSave,
    applyDraft,
    saveScroll,
    scheduleScrollSave,
    restoreScroll,
    generateId,
    collapseChatSidebar,
    expandChatSidebar,
    toggleSessionSearch,
    isGroupOpen,
    toggleGroup,
    openGroupForSession,
    toggleSessionMenu,
    handleSessionAction,
    exportSessionMarkdown,
    togglePinSession,
    forkSession,
    copySessionId,
    revealSessionWorkspace,
    toggleArchiveSession,
    onRailMore,
    markStreamInterrupted,
    finishMessageTiming,
    recoverStreamState,
    createNewChat,
    updateAgentTask,
    createTaskFromTemplate,
    selectSession,
    requestDeleteSession,
    confirmDeleteSession,
    deleteSession,
    startEditTitle,
    saveEditTitle,
    cancelEditTitle,
    clearDraft
  }
}
