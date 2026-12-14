import { t } from '@/i18n'
import { normalizeAgentTaskMeta } from '@shared/agentTask'

import { computed, markRaw, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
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
// 首屏/向前补页与 MessageList 的初始可见窗口（60 条）保持一致；全量补齐使用主进程上限 200
const VIEW_MESSAGE_PAGE = 60
const FULL_MESSAGE_PAGE = 200

function emptyViewState() {
  return {
    activeSessionId: '',
    drafts: {},
    draftAttachments: {},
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
  attachments = ref([]),
  cancelEditMessage,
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
  const pendingStream = ref<any[]>([])
  const suppressAutoScroll = ref(false)
  let disposed = false
  let viewEpoch = 0

  const viewState = ref(emptyViewState())
  const draftAttachmentCache = new Map<string, any[]>()
  const MAX_PERSISTED_ATTACHMENT_CHARS = 500000
  let draftTimer = null
  let scrollTimer = null
  let recoverStreamPromise: Promise<void> | null = null

  function cancelPendingEdit() {
    if (typeof cancelEditMessage === 'function') cancelEditMessage()
  }

  const removeSessionsCleared = onChatSessionsCleared?.((sessionId) => {
    const id = String(sessionId || '')
    if (!id) return
    const session = sessions.value.find((item) => item.id === id)
    if (!session) return
    session.messagesStateVersion = sessionMessageVersion(session) + 1
    if (session.messagesInitialLoad) session.messagesInitialLoad.cancelled = true
    if (session.messagesOlderLoad) session.messagesOlderLoad.cancelled = true
    session.messages = []
    session.messagesLoaded = true
    session.messagesInitialized = true
    session.messagesHasMore = false
    session.messagesNextBeforeSeq = null
    session.messagesTotal = 0
    session.messagesLoading = false
    session.messagesLoadingOlder = false
    delete session.usage
    delete session.contextUsage
    delete session.context
    pendingStream.value = pendingStream.value.filter((entry) => entry?.sessionId !== id)
  })
  onUnmounted(() => removeSessionsCleared?.())

  const currentSession = computed(() => sessions.value.find((s) => s.id === currentSessionId.value))
  const messagesLoading = computed(() => {
    const session = currentSession.value
    return Boolean(session && session.messagesLoading === true && session.messagesInitialized !== true)
  })
  const menuSession = computed(() => sessions.value.find((s) => s.id === sessionMenu.value?.id) || null)

  // 切换会话或卸载时同步推进视口代际，让仍在进行的首批/向前补页请求在返回后自行丢弃
  watch(
    currentSessionId,
    () => {
      viewEpoch += 1
    },
    { flush: 'sync' }
  )

  function loadViewState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(VIEW_STATE_KEY))
      if (parsed && typeof parsed === 'object') {
        viewState.value = {
          activeSessionId: typeof parsed.activeSessionId === 'string' ? parsed.activeSessionId : '',
          drafts: parsed.drafts && typeof parsed.drafts === 'object' ? parsed.drafts : {},
          draftAttachments:
            parsed.draftAttachments && typeof parsed.draftAttachments === 'object' ? parsed.draftAttachments : {},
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
    const files = (Array.isArray(attachments.value) ? attachments.value : []).map((item) => ({ ...item }))
    if (files.length) draftAttachmentCache.set(id, files)
    else draftAttachmentCache.delete(id)
    const serialized = files.length ? JSON.stringify(files) : ''
    if (serialized && serialized.length <= MAX_PERSISTED_ATTACHMENT_CHARS) {
      viewState.value.draftAttachments[id] = files
    } else {
      delete viewState.value.draftAttachments[id]
    }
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
    const cached = id ? draftAttachmentCache.get(id) : null
    const files =
      cached || (id && Array.isArray(viewState.value.draftAttachments[id]) ? viewState.value.draftAttachments[id] : [])
    attachments.value = files.map((item) => ({ ...item }))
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
    return nextTick(() => {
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

  function normalizePendingEntries(value) {
    const list = Array.isArray(value) ? value : value && typeof value === 'object' ? [value] : []
    const seen = new Set<any>()
    return list.filter((entry) => {
      if (!entry || typeof entry !== 'object') return false
      if (typeof entry.requestId !== 'string' || !entry.requestId) return false
      if (typeof entry.sessionId !== 'string' || !entry.sessionId) return false
      if (seen.has(entry.requestId)) return false
      seen.add(entry.requestId)
      return true
    })
  }

  function loadPendingStream() {
    try {
      const parsed = JSON.parse(localStorage.getItem(PENDING_STREAM_KEY))
      pendingStream.value = normalizePendingEntries(parsed)
    } catch {
      pendingStream.value = []
    }
  }

  function persistPendingStream(value) {
    const entries = normalizePendingEntries(value)
    pendingStream.value = entries
    try {
      if (entries.length) localStorage.setItem(PENDING_STREAM_KEY, JSON.stringify(entries))
      else localStorage.removeItem(PENDING_STREAM_KEY)
    } catch {
      // 本地存储不可用时只影响跨页面恢复
    }
  }

  function sessionMessageVersion(session) {
    return Number(session?.messagesStateVersion) || 0
  }

  function initSessionMessageState(session, { loaded = false } = {}) {
    if (!Array.isArray(session.messages)) session.messages = []
    session.messagesLoaded = loaded
    session.messagesInitialized = loaded
    session.messagesHasMore = false
    session.messagesNextBeforeSeq = null
    session.messagesTotal = loaded ? session.messages.length : 0
    session.messagesLoading = false
    session.messagesLoadingOlder = false
    session.messagesStateVersion = 0
    delete session.messagesPromise
    delete session.messagesInitialLoad
    delete session.messagesOlderLoad
  }

  function parseMessagePage(result) {
    if (!result || typeof result !== 'object') return null
    if (typeof result.hasMore !== 'boolean') return null
    if (!Array.isArray(result.items)) return null
    const items = result.items
    const messages = items.map((item) => item?.message).filter((message) => message && typeof message === 'object')
    const total = Number(result.total) || 0
    if (!messages.length && total > 0) return null
    return {
      messages,
      total,
      hasMore: result.hasMore,
      nextBeforeSeq: result.hasMore ? Number(result.nextBeforeSeq) : null
    }
  }

  function isValidAdvancingCursor(nextBeforeSeq, previousBeforeSeq) {
    if (!Number.isFinite(nextBeforeSeq) || nextBeforeSeq <= 0) return false
    if (previousBeforeSeq !== undefined && nextBeforeSeq >= previousBeforeSeq) return false
    return true
  }

  function prepareSessionMessages(messages) {
    ensureMessageIds(messages)
    for (const message of messages) normalizeLegacyThinking(message)
  }

  function isInitialLoadCurrent(session, load, epoch, version) {
    return !disposed && !load.cancelled && epoch === viewEpoch && version === sessionMessageVersion(session)
  }

  function loadInitialSessionMessages(session) {
    if (!session) return Promise.resolve(false)
    if (disposed) return Promise.resolve(false)
    if (session.messagesLoaded === true || session.messagesInitialized === true) return Promise.resolve(true)
    if (session.messagesPromise) {
      const fullPromise = session.messagesPromise
      return fullPromise.then(() => {
        if (session.messagesLoaded === true || session.messagesInitialized === true) return true
        if (disposed) return false
        return loadInitialSessionMessages(session)
      })
    }
    const previous = session.messagesInitialLoad
    if (previous && !previous.cancelled && previous.epoch === viewEpoch) return previous.promise
    const epoch = viewEpoch
    const version = sessionMessageVersion(session)
    const load: any = markRaw({ epoch, version, cancelled: false, promise: null })
    session.messagesInitialLoad = load
    session.messagesLoading = true
    const promise = (async () => {
      try {
        const result = await chatMessagePage({ sessionId: session.id, limit: VIEW_MESSAGE_PAGE })
        if (!isInitialLoadCurrent(session, load, epoch, version)) return false
        const page = parseMessagePage(result)
        if (!page) throw new Error('invalid page')
        if (page.hasMore) {
          if (!page.messages.length) throw new Error('empty page')
          if (!isValidAdvancingCursor(page.nextBeforeSeq, undefined)) throw new Error('invalid cursor')
        }
        prepareSessionMessages(page.messages)
        if (!isInitialLoadCurrent(session, load, epoch, version)) return false
        session.messages = page.messages
        session.messagesInitialized = true
        session.messagesHasMore = page.hasMore
        session.messagesNextBeforeSeq = page.hasMore ? page.nextBeforeSeq : null
        session.messagesLoaded = !page.hasMore
        session.messagesTotal = page.total
        return true
      } catch {
        if (isInitialLoadCurrent(session, load, epoch, version)) {
          showError(t('会话消息加载失败，请重新打开会话'))
        }
        return false
      } finally {
        if (!disposed && session.messagesInitialLoad === load) {
          delete session.messagesInitialLoad
          session.messagesLoading = false
        }
      }
    })()
    load.promise = promise
    return promise
  }

  function loadOlderMessages(session) {
    if (!session) return Promise.resolve(false)
    if (disposed) return Promise.resolve(false)
    if (session.messagesLoaded === true || session.messagesInitialized !== true || session.messagesHasMore !== true) {
      return Promise.resolve(false)
    }
    if (session.messagesPromise) {
      const fullPromise = session.messagesPromise
      return fullPromise.then(() => {
        if (session.messagesLoaded === true) return true
        if (disposed) return false
        return loadOlderMessages(session)
      })
    }
    const previous = session.messagesOlderLoad
    if (previous && !previous.cancelled && previous.epoch === viewEpoch) return previous.promise
    const beforeSeq = Number(session.messagesNextBeforeSeq)
    if (!Number.isFinite(beforeSeq) || beforeSeq <= 0) {
      if (!disposed) showError(t('加载更早消息失败，请重试'))
      return Promise.resolve(false)
    }
    const epoch = viewEpoch
    const version = sessionMessageVersion(session)
    const load: any = markRaw({ epoch, version, cancelled: false, promise: null })
    session.messagesOlderLoad = load
    session.messagesLoadingOlder = true
    const promise = (async () => {
      try {
        const result = await chatMessagePage({ sessionId: session.id, limit: VIEW_MESSAGE_PAGE, beforeSeq })
        if (!isInitialLoadCurrent(session, load, epoch, version)) return false
        const page = parseMessagePage(result)
        if (!page) throw new Error('invalid page')
        if (!page.messages.length) throw new Error('empty page')
        if (page.hasMore) {
          if (!isValidAdvancingCursor(page.nextBeforeSeq, beforeSeq)) throw new Error('invalid cursor')
        }
        prepareSessionMessages(page.messages)
        if (!isInitialLoadCurrent(session, load, epoch, version)) return false
        const existing = Array.isArray(session.messages) ? session.messages : []
        session.messages = [...page.messages, ...existing]
        session.messagesInitialized = true
        session.messagesHasMore = page.hasMore
        session.messagesNextBeforeSeq = page.hasMore ? page.nextBeforeSeq : null
        session.messagesLoaded = !page.hasMore
        session.messagesTotal = page.total || session.messagesTotal
        return true
      } catch {
        if (isInitialLoadCurrent(session, load, epoch, version)) {
          showError(t('加载更早消息失败，请重试'))
        }
        return false
      } finally {
        if (!disposed && session.messagesOlderLoad === load) {
          delete session.messagesOlderLoad
          session.messagesLoadingOlder = false
        }
      }
    })()
    load.promise = promise
    return promise
  }

  function ensureSessionMessages(session) {
    if (!session) return Promise.resolve(false)
    if (session.messagesLoaded === true) return Promise.resolve(true)
    if (disposed) return Promise.resolve(false)
    if (session.messagesPromise) return session.messagesPromise.then(() => session.messagesLoaded === true)
    const version = sessionMessageVersion(session)
    const loadPromise = Promise.resolve()
      .then(async () => {
        try {
          const initialLoad = session.messagesInitialLoad
          if (initialLoad?.promise) {
            try {
              await initialLoad.promise
            } catch {
              // 首批失败或已取消时，显式全量操作继续尝试
            }
          }
          if (disposed) return false
          if (session.messagesLoaded === true) return true
          if (version !== sessionMessageVersion(session)) return false
          const olderLoad = session.messagesOlderLoad
          if (olderLoad?.promise) {
            try {
              await olderLoad.promise
            } catch {
              // 忽略向前补页失败，继续补齐
            }
          }
          if (disposed) return false
          if (session.messagesLoaded === true) return true
          if (version !== sessionMessageVersion(session)) return false

          let messages =
            session.messagesInitialized === true && Array.isArray(session.messages) ? session.messages.slice() : []
          if (session.messagesInitialized === true && session.messagesHasMore !== true) {
            prepareSessionMessages(messages)
            if (disposed || version !== sessionMessageVersion(session)) return false
            session.messages = messages
            session.messagesLoaded = true
            session.messagesHasMore = false
            session.messagesNextBeforeSeq = null
            return true
          }
          let beforeSeq
          if (session.messagesInitialized === true) {
            beforeSeq = Number(session.messagesNextBeforeSeq)
            if (!Number.isFinite(beforeSeq) || beforeSeq <= 0) throw new Error('invalid cursor')
          }
          const hasPriorMessages = session.messagesInitialized === true
          let pageIndex = 0
          let total = Number(session.messagesTotal) || 0
          while (true) {
            if (disposed) return false
            if (version !== sessionMessageVersion(session)) return false
            const request: any = { sessionId: session.id, limit: FULL_MESSAGE_PAGE }
            if (beforeSeq !== undefined) request.beforeSeq = beforeSeq
            const result = await chatMessagePage(request)
            if (disposed) return false
            if (version !== sessionMessageVersion(session)) return false
            const page = parseMessagePage(result)
            if (!page) throw new Error('invalid page')
            if (!page.messages.length && (page.hasMore || hasPriorMessages || pageIndex > 0)) {
              throw new Error('empty page')
            }
            pageIndex += 1
            if (page.hasMore) {
              if (!isValidAdvancingCursor(page.nextBeforeSeq, beforeSeq)) throw new Error('invalid cursor')
            }
            total = page.total || total
            messages = [...page.messages, ...messages]
            if (!page.hasMore) {
              prepareSessionMessages(messages)
              if (disposed || version !== sessionMessageVersion(session)) return false
              session.messages = messages
              session.messagesInitialized = true
              session.messagesHasMore = false
              session.messagesNextBeforeSeq = null
              session.messagesLoaded = true
              session.messagesTotal = total
              return true
            }
            beforeSeq = page.nextBeforeSeq
          }
        } catch {
          if (!disposed) showError(t('会话消息加载失败，请重新打开会话'))
          return false
        }
      })
      .finally(() => {
        if (session.messagesPromise === loadPromise) delete session.messagesPromise
      })
    session.messagesPromise = loadPromise
    return loadPromise.then(() => session.messagesLoaded === true)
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
    if (disposed) return
    const loaded = await chatSessionMetas()
    if (disposed) return
    viewEpoch += 1
    sessions.value = (Array.isArray(loaded) ? loaded : []).map((session) => {
      const next = { ...session, messages: [] }
      initSessionMessageState(next, { loaded: false })
      return next
    })
    for (const session of sessions.value) {
      if (typeof session.workspace !== 'string') session.workspace = ''
    }
    const savedId = viewState.value.activeSessionId
    const active = sessions.value.find((session) => session.id === savedId) || sessions.value[0]
    currentSessionId.value = active?.id || ''
    viewState.value.activeSessionId = currentSessionId.value
    if (active) await loadInitialSessionMessages(active)
  }

  function serializeSession(session, { metaOnly = false } = {}) {
    try {
      const payload = JSON.parse(JSON.stringify(session))
      delete payload.messagesLoading
      delete payload.messagesLoadingOlder
      delete payload.messagesInitialLoad
      delete payload.messagesOlderLoad
      delete payload.messagesPromise
      delete payload.messagesStateVersion
      delete payload.messagesInitialized
      delete payload.messagesHasMore
      delete payload.messagesNextBeforeSeq
      delete payload.messagesTotal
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
    const loaded = await ensureSessionMessages(session)
    if (disposed || !loaded || session.messagesLoaded !== true) return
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
    const loaded = await ensureSessionMessages(session)
    if (disposed || !loaded || session.messagesLoaded !== true) return
    const markdown = buildSessionMarkdown(session)
    const result = await chatExportMarkdown({ markdown, fileName: session.title || 'chat' })
    if (disposed) return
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
    cancelPendingEdit()
    saveDraft()
    saveScroll()
    const loaded = await ensureSessionMessages(session)
    if (disposed || !loaded || session.messagesLoaded !== true) return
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
    initSessionMessageState(fork, { loaded: true })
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
        cancelPendingEdit()
        saveDraft()
        saveScroll()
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

  function repairSessionStreamingIfStale(session, pendingSessionIds?: Set<string>) {
    if (!session?.messagesLoaded) return false
    const pendingIds =
      pendingSessionIds || new Set(normalizePendingEntries(pendingStream.value).map((entry) => entry.sessionId))
    if (pendingIds.has(session.id)) return false
    let changed = false
    for (const message of session.messages || []) {
      if (!message?.isStreaming) continue
      markStreamInterrupted(message)
      changed = true
    }
    return changed
  }

  function repairLoadedStreamingSessions(pendingSessionIds?: Set<string>) {
    const pendingIds =
      pendingSessionIds || new Set(normalizePendingEntries(pendingStream.value).map((entry) => entry.sessionId))
    const changedSessions: any[] = []
    for (const session of sessions.value) {
      if (repairSessionStreamingIfStale(session, pendingIds)) changedSessions.push(session)
    }
    for (const session of changedSessions) saveSessions(session.id)
  }

  function prunePendingEntriesForLoadedSessions(entries: any[]) {
    let changed = false
    const kept = entries.filter((entry) => {
      const session = sessions.value.find((item) => item.id === entry.sessionId)
      if (!session) {
        changed = true
        return false
      }
      if (session.messagesLoaded !== true) return true
      const hasStreamingAssistant = (session.messages || []).some(
        (message) => message?.role === 'assistant' && message.isStreaming
      )
      if (!hasStreamingAssistant) {
        changed = true
        return false
      }
      return true
    })
    if (changed) persistPendingStream(kept)
    return kept
  }

  function recoverStreamState() {
    if (recoverStreamPromise) return recoverStreamPromise
    loadPendingStream()
    const initialEntries = normalizePendingEntries(pendingStream.value)
    repairLoadedStreamingSessions(new Set(initialEntries.map((entry) => entry.sessionId)))
    if (initialEntries.length === 0) return Promise.resolve()
    recoverStreamPromise = (async () => {
      const sessionIds = Array.from(new Set(initialEntries.map((entry) => entry.sessionId)))
      for (const sessionId of sessionIds) {
        const session = sessions.value.find((item) => item.id === sessionId)
        if (!session || session.messagesLoaded) continue
        try {
          await ensureSessionMessages(session)
        } catch {
          // 加载失败时保留 pendingStream 与占位消息，等待下次打开或恢复重试
        }
        if (disposed) return
      }
      const keptEntries = prunePendingEntriesForLoadedSessions(normalizePendingEntries(pendingStream.value))
      repairLoadedStreamingSessions(new Set(keptEntries.map((entry) => entry.sessionId)))
    })().finally(() => {
      recoverStreamPromise = null
    })
    return recoverStreamPromise
  }

  function createNewChat(workspace = '') {
    cancelPendingEdit()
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
    initSessionMessageState(newSession, { loaded: true })
    sessions.value.unshift(newSession)
    delete viewState.value.scrolls[newSession.id]
    delete viewState.value.drafts[newSession.id]
    draftAttachmentCache.delete(newSession.id)
    delete viewState.value.draftAttachments[newSession.id]
    viewState.value.activeSessionId = newSession.id
    currentSessionId.value = newSession.id
    applyDraft(newSession.id)
    saveSessions(newSession.id)
  }

  function updateAgentTask(patch = {}) {
    if (!currentSession.value) createNewChat('')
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
      if (existing && existing.messagesInitialized !== true) await loadInitialSessionMessages(existing)
      return
    }
    cancelPendingEdit()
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
      if (session.messagesInitialized !== true) await loadInitialSessionMessages(session)
      if (disposed) return
      if (session.messagesLoaded === true && repairSessionStreamingIfStale(session)) saveSessions(session.id)
    }
    await nextTick()
    if (disposed) return
    await restoreScroll()
    if (disposed) return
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
    if (currentSessionId.value === id) cancelPendingEdit()
    saveDraft()
    saveScroll()
    sessions.value.splice(index, 1)
    delete viewState.value.drafts[id]
    delete viewState.value.draftAttachments[id]
    draftAttachmentCache.delete(id)
    delete viewState.value.scrolls[id]
    if (currentSessionId.value === id) {
      const nextSession = sessions.value.find((session) => !session.archived) || sessions.value[0]
      viewState.value.activeSessionId = nextSession?.id || ''
      suppressAutoScroll.value = true
      currentSessionId.value = nextSession?.id || ''
      applyDraft(viewState.value.activeSessionId)
      if (nextSession && nextSession.messagesInitialized !== true) {
        void loadInitialSessionMessages(nextSession).then((loaded) => {
          if (loaded && !disposed) restoreScroll()
        })
      }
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
    delete viewState.value.draftAttachments[id]
    draftAttachmentCache.delete(id)
    persistViewState()
  }

  watch(showArchived, persistViewState)
  watch(collapsedGroups, persistViewState, { deep: true })
  watch(
    attachments,
    () => {
      if (currentSessionId.value) scheduleDraftSave()
    },
    { deep: true }
  )

  onUnmounted(() => {
    disposed = true
    viewEpoch += 1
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
    loadOlderMessages,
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
