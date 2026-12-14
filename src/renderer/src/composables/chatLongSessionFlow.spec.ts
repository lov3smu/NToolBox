import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, defineComponent, h, nextTick, ref } from 'vue'
import { useChatSessions } from '@/composables/useChatSessions'
import { useChatStream } from '@/composables/useChatStream'

// 组合式函数内部的 onMounted/onUnmounted 需要活跃组件实例：用无 DOM 渲染器挂载宿主组件
const renderer = createRenderer({
  patchProp() {},
  insert() {},
  remove() {},
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  setText() {},
  setElementText() {},
  parentNode: () => null,
  nextSibling: () => null,
  querySelector: () => null,
  setScopeId() {},
  cloneNode: (node) => node,
  insertStaticContent: () => [{}, {}]
})

const mountedApps = new Set<any>()

const api = vi.hoisted(() => ({
  chatStream: vi.fn(),
  chatSaveSession: vi.fn(),
  chatSessionMetas: vi.fn(),
  chatMessagePage: vi.fn(),
  chatImportSessions: vi.fn(),
  chatDeleteSession: vi.fn(),
  chatExportMarkdown: vi.fn(),
  cancelChatStream: vi.fn(),
  chatPauseStream: vi.fn(),
  chatSteer: vi.fn(),
  compressChatContext: vi.fn(),
  isChatStreamActive: vi.fn(),
  respondChatApproval: vi.fn(),
  rollbackChatRun: vi.fn(),
  onChatStreamChunk: vi.fn(),
  onChatStreamEnd: vi.fn(),
  onChatApprovalRequest: vi.fn(),
  onChatApprovalResolved: vi.fn(),
  onChatSessionsCleared: vi.fn(() => vi.fn())
}))

vi.mock('@/i18n', () => ({ t: (key) => key }))
vi.mock('@/ipc', () => api)

function createPageBackend(total) {
  const messages = Array.from({ length: total }, (_, seq) => ({
    id: `m-${seq}`,
    role: seq % 2 === 0 ? 'user' : 'assistant',
    content: `msg ${seq}`
  }))
  const fn = vi.fn(async (request: any = {}) => {
    const size = Math.min(200, Math.max(60, Number(request.limit) || 60))
    const end = request.beforeSeq === undefined ? total : Math.min(total, Number(request.beforeSeq))
    const start = Math.max(0, end - size)
    const items = []
    for (let seq = start; seq < end; seq += 1) items.push({ seq, message: messages[seq] })
    return {
      items,
      total,
      hasMore: start > 0 && end - start === size,
      nextBeforeSeq: items.length ? start : null
    }
  })
  return { fn, messages }
}

function createChatSession() {
  const inputText = ref('')
  const attachments = ref([])
  const selectedProvider = ref('bailian')
  const selectedModel = ref('qwen-max')
  const showSuccess = vi.fn()
  const showError = vi.fn()
  let result
  const app = renderer.createApp(
    defineComponent({
      setup() {
        const session = useChatSessions({
          inputText,
          attachments,
          messagesContainer: ref(null),
          atBottom: ref(true),
          selectedProvider,
          selectedModel,
          applyProviderModels: vi.fn(),
          resizeInput: vi.fn(),
          openMemoryPage: vi.fn(),
          copyToClipboard: vi.fn(async () => true),
          openWorkspacePath: vi.fn(),
          showSuccess,
          showError
        })
        const stream = useChatStream({
          sessions: session.sessions,
          currentSessionId: session.currentSessionId,
          currentSession: session.currentSession,
          inputText,
          editingMessageIndex: ref(null),
          attachments,
          hasCurrentApiKey: ref(true),
          currentProvider: ref({ name: '百炼' }),
          selectedProvider,
          selectedModel,
          modelSupportsThinking: ref(false),
          thinkingMode: ref('auto'),
          approvalMode: ref('auto'),
          compressThreshold: ref(0.7),
          compressKeepRecent: ref(6),
          contextPanelOpen: session.contextPanelOpen,
          contextWindowSize: ref(1000000),
          pendingStream: session.pendingStream,
          persistPendingStream: session.persistPendingStream,
          saveSessions: session.saveSessions,
          ensureSessionMessages: session.ensureSessionMessages,
          markStreamInterrupted: session.markStreamInterrupted,
          clearDraft: session.clearDraft,
          createNewChat: session.createNewChat,
          finishMessageTiming: session.finishMessageTiming,
          scrollToBottom: vi.fn(),
          followBottom: vi.fn(),
          refreshWorkspaceInfo: vi.fn(),
          refreshRunStats: vi.fn(),
          resizeInput: vi.fn(),
          showSuccess,
          showError,
          toggleContextPanel: vi.fn()
        })
        result = { inputText, attachments, session, stream, showSuccess, showError }
        return () => h('div')
      }
    })
  )
  app.mount({})
  mountedApps.add(app)
  result.unmount = () => {
    if (!mountedApps.delete(app)) return
    app.unmount()
  }
  return result
}

async function flush() {
  await Promise.resolve()
  await nextTick()
  await Promise.resolve()
}

beforeEach(() => {
  vi.clearAllMocks()
  const store = new Map()
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  }
  api.chatStream.mockResolvedValue({ success: true })
  api.chatSaveSession.mockResolvedValue(true)
  api.chatSessionMetas.mockResolvedValue([])
  api.chatImportSessions.mockResolvedValue(0)
  api.chatMessagePage.mockResolvedValue({ items: [], total: 0, hasMore: false, nextBeforeSeq: null })
  api.chatDeleteSession.mockResolvedValue(true)
  api.chatExportMarkdown.mockResolvedValue({ success: true })
  api.isChatStreamActive.mockResolvedValue(true)
  api.compressChatContext.mockResolvedValue({ success: false })
  api.onChatStreamChunk.mockReturnValue(vi.fn())
  api.onChatStreamEnd.mockReturnValue(vi.fn())
  api.onChatApprovalRequest.mockReturnValue(vi.fn())
  api.onChatApprovalResolved.mockReturnValue(vi.fn())
})

afterEach(() => {
  for (const app of [...mountedApps]) {
    mountedApps.delete(app)
    app.unmount()
  }
})

describe('chat long-session full-history operations', () => {
  it('fills the full history before sending and sends every earlier message to chatStream', async () => {
    const backend = createPageBackend(500)
    api.chatMessagePage.mockImplementation(backend.fn)
    api.chatSessionMetas.mockResolvedValue([{ id: 's1', title: '长会话' }])
    const { inputText, session, stream, showError } = createChatSession()
    session.loadViewState()
    await session.loadSessions()
    const current = session.currentSession.value
    expect(current.messages).toHaveLength(60)

    inputText.value = '继续'
    await stream.sendMessage()

    expect(api.chatStream).toHaveBeenCalledTimes(1)
    const [history] = api.chatStream.mock.calls[0]
    expect(history).toHaveLength(501)
    expect(history[0]).toEqual({ role: 'user', content: 'msg 0' })
    expect(history.at(-1)).toEqual({ role: 'user', content: '继续' })
    expect(current.messages).toHaveLength(502)
    expect(current.messages[0].content).toBe('msg 0')
    expect(current.messagesLoaded).toBe(true)
    expect(current.messagesHasMore).toBe(false)
    expect(api.chatMessagePage.mock.calls.slice(1).every((call) => call[0].limit === 200)).toBe(true)
    const lastSaved = api.chatSaveSession.mock.calls.at(-1)[0]
    expect(lastSaved.messages).toHaveLength(502)
    expect(lastSaved.messages[0].content).toBe('msg 0')
    expect(showError).not.toHaveBeenCalled()
  })

  it('exports the complete history even when only the first page was open', async () => {
    const backend = createPageBackend(500)
    api.chatMessagePage.mockImplementation(backend.fn)
    api.chatSessionMetas.mockResolvedValue([{ id: 's1', title: '长会话' }])
    const { session, showSuccess, showError } = createChatSession()
    session.loadViewState()
    await session.loadSessions()
    const current = session.currentSession.value
    expect(current.messages).toHaveLength(60)

    await session.exportSessionMarkdown('s1')

    expect(current.messages).toHaveLength(500)
    expect(current.messagesLoaded).toBe(true)
    expect(api.chatExportMarkdown).toHaveBeenCalledTimes(1)
    const { markdown } = api.chatExportMarkdown.mock.calls[0][0]
    expect(markdown).toContain('msg 0')
    expect(markdown).toContain('msg 499')
    expect(showSuccess).toHaveBeenCalledTimes(1)
    expect(showError).not.toHaveBeenCalled()
  })

  it('forks with the complete history even when only the first page was open', async () => {
    const backend = createPageBackend(500)
    api.chatMessagePage.mockImplementation(backend.fn)
    api.chatSessionMetas.mockResolvedValue([{ id: 's1', title: '长会话' }])
    const { session, showError } = createChatSession()
    session.loadViewState()
    await session.loadSessions()
    const current = session.currentSession.value
    expect(current.messages).toHaveLength(60)

    await session.forkSession('s1')
    await flush()

    const fork = session.sessions.value.find((item) => item.forkedFrom === 's1')
    expect(fork).toBeTruthy()
    expect(fork.messages).toHaveLength(500)
    expect(fork.messages[0].content).toBe('msg 0')
    expect(fork.messages.at(-1).content).toBe('msg 499')
    expect(fork.messagesLoaded).toBe(true)
    expect(fork.messagesInitialized).toBe(true)
    expect(fork.messagesHasMore).toBe(false)
    expect(session.currentSessionId.value).toBe(fork.id)
    const savedFork = api.chatSaveSession.mock.calls.find((call) => call[0].id === fork.id)
    expect(savedFork?.[0].messages).toHaveLength(500)
    expect(showError).not.toHaveBeenCalled()
  })

  it('aborts send without saving or notifying when unmounted during full loading', async () => {
    const backend = createPageBackend(500)
    let fullResolve: any = null
    api.chatMessagePage.mockImplementation((request) => {
      if (request.limit === 60) return backend.fn(request)
      return new Promise((resolve) => {
        fullResolve = resolve
      })
    })
    api.chatSessionMetas.mockResolvedValue([{ id: 's1', title: '长会话' }])
    const { inputText, session, stream, showError, unmount } = createChatSession()
    session.loadViewState()
    await session.loadSessions()
    const current = session.currentSession.value
    expect(current.messages).toHaveLength(60)

    inputText.value = '继续'
    const sending = stream.sendMessage()
    await vi.waitFor(() => expect(typeof fullResolve).toBe('function'))
    const fullRequest = api.chatMessagePage.mock.calls.at(-1)[0]
    unmount()
    fullResolve(await backend.fn(fullRequest))
    await sending
    await flush()

    expect(api.chatStream).not.toHaveBeenCalled()
    expect(api.chatSaveSession).not.toHaveBeenCalled()
    expect(showError).not.toHaveBeenCalled()
    expect(current.messages).toHaveLength(60)
    expect(current.messages.at(-1).content).not.toBe('继续')
    expect(current.messagesLoaded).toBe(false)
    expect(current.messagesHasMore).toBe(true)
  })
})
