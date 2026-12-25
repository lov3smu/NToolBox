import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, defineComponent, h, ref } from 'vue'
import { useChatSessions } from '@/composables/useChatSessions'
import { useChatStream } from '@/composables/useChatStream'

// 组合式函数内部的 onUnmounted 需要活跃组件实例：用无 DOM 渲染器挂载宿主组件，
// 避免在组件 setup 之外直接调用时触发 Vue 生命周期警告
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

const mountedApps = []

function inComponent(setupFn) {
  let result
  const app = renderer.createApp(
    defineComponent({
      setup() {
        result = setupFn()
        return () => h('div')
      }
    })
  )
  app.mount({})
  mountedApps.push(app)
  return result
}

afterEach(() => {
  while (mountedApps.length) mountedApps.pop().unmount()
})

const api = vi.hoisted(() => ({
  chatStream: vi.fn(),
  chatSaveSession: vi.fn(),
  chatSessionMetas: vi.fn(),
  chatMessagePage: vi.fn(),
  chatImportSessions: vi.fn(),
  chatDeleteSession: vi.fn(),
  cancelChatStream: vi.fn(),
  compressChatContext: vi.fn(),
  isChatStreamActive: vi.fn(),
  respondChatApproval: vi.fn(),
  rollbackChatRun: vi.fn(),
  onChatStreamChunk: vi.fn(),
  onChatStreamEnd: vi.fn(),
  onChatApprovalRequest: vi.fn(),
  onChatApprovalResolved: vi.fn(),
  onChatSessionsCleared: vi.fn()
}))

vi.mock('@/i18n', () => ({ t: (key) => key }))

vi.mock('@/ipc', () => api)

function createChatSession({ editingMessageIndex = ref(null), scrollToBottom = vi.fn(), followBottom = vi.fn() } = {}) {
  const inputText = ref('')
  const attachments = ref([])
  const selectedProvider = ref('bailian')
  const selectedModel = ref('qwen-max')
  return inComponent(() => {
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
      showSuccess: vi.fn(),
      showError: vi.fn()
    })
    const stream = useChatStream({
      sessions: session.sessions,
      currentSessionId: session.currentSessionId,
      currentSession: session.currentSession,
      inputText,
      editingMessageIndex,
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
      markStreamInterrupted: session.markStreamInterrupted,
      clearDraft: session.clearDraft,
      createNewChat: session.createNewChat,
      finishMessageTiming: session.finishMessageTiming,
      scrollToBottom,
      followBottom,
      refreshWorkspaceInfo: vi.fn(),
      refreshRunStats: vi.fn(),
      resizeInput: vi.fn(),
      showSuccess: vi.fn(),
      showError: vi.fn(),
      toggleContextPanel: vi.fn()
    })
    return { inputText, attachments, session, stream, editingMessageIndex, scrollToBottom, followBottom }
  })
}

describe('chat send flow', () => {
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
    api.chatImportSessions.mockResolvedValue({ imported: 0 })
    api.chatSessionMetas.mockResolvedValue([])
    api.chatMessagePage.mockResolvedValue({ items: [], total: 0, hasMore: false, nextBeforeSeq: null })
    api.chatDeleteSession.mockResolvedValue(true)
    api.isChatStreamActive.mockResolvedValue(true)
    api.compressChatContext.mockResolvedValue({ success: false })
    api.onChatStreamChunk.mockReturnValue(vi.fn())
    api.onChatStreamEnd.mockReturnValue(vi.fn())
    api.onChatApprovalRequest.mockReturnValue(vi.fn())
  })

  it('sends the first message of a new session and streams a reply', async () => {
    const { inputText, session, stream } = createChatSession()
    session.createNewChat()
    inputText.value = '帮我介绍一下这个项目'

    await stream.sendMessage()

    expect(api.chatStream).toHaveBeenCalledTimes(1)
    const [messages, options] = api.chatStream.mock.calls[0]
    expect(messages).toEqual([{ role: 'user', content: '帮我介绍一下这个项目' }])
    expect(options.requestId).toBe(stream.currentRequestId.value)

    const current = session.currentSession.value
    expect(current.title).toBe('帮我介绍一下这个项目')
    expect(current.messages).toHaveLength(2)
    expect(current.messages[1]).toMatchObject({ role: 'assistant', isStreaming: true })
    expect(stream.loading.value).toBe(true)
  })

  it('follows stream updates at the bottom without forcing scroll for new user messages', async () => {
    const { inputText, session, stream, scrollToBottom, followBottom } = createChatSession()
    session.createNewChat()
    inputText.value = '流式回复'
    await stream.sendMessage()

    expect(scrollToBottom).toHaveBeenCalledTimes(1)
    expect(followBottom).not.toHaveBeenCalled()

    const requestId = stream.currentRequestId.value
    const chunkListener = api.onChatStreamChunk.mock.calls.at(-1)[0]
    const approvalListener = api.onChatApprovalRequest.mock.calls.at(-1)[0]
    const endListener = api.onChatStreamEnd.mock.calls.at(-1)[0]

    vi.useFakeTimers()
    chunkListener({ requestId, kind: 'content', text: '正在输出' })
    vi.advanceTimersByTime(48)
    vi.useRealTimers()
    expect(followBottom).toHaveBeenCalledTimes(1)

    approvalListener({ requestId, approvalId: 'approval-1', tool: 'file-ops', risk: 'write' })
    expect(followBottom).toHaveBeenCalledTimes(2)

    endListener({ requestId, success: true, cancelled: false })
    expect(followBottom).toHaveBeenCalledTimes(3)
    expect(scrollToBottom).toHaveBeenCalledTimes(1)
  })

  it('does not send legacy session tool allowlist as the tool name filter', async () => {
    const { inputText, session, stream } = createChatSession()
    session.createNewChat()
    session.currentSession.value.toolAllowlist = ['file-ops:write', 'tool-search:*']
    inputText.value = '查看文件'

    await stream.sendMessage()

    const [, options] = api.chatStream.mock.calls.at(-1)
    expect(options.toolsEnabled).toBe(true)
    expect(options.allowedTools).toBeUndefined()
  })

  it('keeps approval decisions in the main process instead of writing the session allowlist', async () => {
    const { session, stream } = createChatSession()
    session.createNewChat()
    const sessionApproval = { approvalId: 'approval-session', status: 'pending', key: 'file-ops:write' }
    const alwaysApproval = { approvalId: 'approval-always', status: 'pending', key: 'tool-search:*' }
    session.currentSession.value.messages = [
      { role: 'assistant', content: '', approvals: [sessionApproval, alwaysApproval] }
    ]
    api.respondChatApproval.mockResolvedValue({ ok: true, reason: 'allowed' })

    await stream.respondApproval(sessionApproval, 'allow_session')
    await stream.respondApproval(alwaysApproval, 'allow_always')

    expect(sessionApproval.status).toBe('session')
    expect(alwaysApproval.status).toBe('always')
    expect(session.currentSession.value.toolAllowlist).toBeUndefined()
    expect(api.respondChatApproval).toHaveBeenNthCalledWith(1, 'approval-session', { decision: 'allow_session' })
    expect(api.respondChatApproval).toHaveBeenNthCalledWith(2, 'approval-always', { decision: 'allow_always' })
  })

  it('keeps chat draft attachments scoped to each conversation', async () => {
    const { inputText, attachments, session } = createChatSession()
    session.createNewChat()
    const firstId = session.currentSessionId.value
    inputText.value = '第一会话草稿'
    attachments.value = [{ id: 'att-1', kind: 'file', name: 'notes.txt', content: 'hello' }]

    session.createNewChat()
    const secondId = session.currentSessionId.value
    expect(secondId).not.toBe(firstId)
    expect(attachments.value).toEqual([])

    await session.selectSession(firstId)
    expect(inputText.value).toBe('第一会话草稿')
    expect(attachments.value).toEqual([{ id: 'att-1', kind: 'file', name: 'notes.txt', content: 'hello' }])

    await session.selectSession(secondId)
    expect(attachments.value).toEqual([])
  })

  it('allows running another conversation while a run is active', async () => {
    const { inputText, session, stream } = createChatSession()
    session.createNewChat()
    const firstId = session.currentSessionId.value
    inputText.value = '第一条消息'
    await stream.sendMessage()
    expect(api.chatStream).toHaveBeenCalledTimes(1)
    const firstRequestId = stream.currentRequestId.value
    const endFirst = api.onChatStreamEnd.mock.calls.at(-1)[0]
    const chunkFirst = api.onChatStreamChunk.mock.calls.at(-1)[0]
    expect(stream.loading.value).toBe(true)

    session.createNewChat()
    const secondId = session.currentSessionId.value
    inputText.value = '另一个会话的消息'
    expect(stream.sessionLoading.value).toBe(false)
    await stream.sendMessage()

    expect(api.chatStream).toHaveBeenCalledTimes(2)
    const secondRequestId = stream.currentRequestId.value
    expect(secondRequestId).not.toBe(firstRequestId)
    expect(stream.loading.value).toBe(true)
    expect(session.pendingStream.value).toHaveLength(2)

    vi.useFakeTimers()
    chunkFirst({ requestId: firstRequestId, kind: 'content', text: '第一个会话仍在生成' })
    vi.advanceTimersByTime(48)
    vi.useRealTimers()
    expect(session.currentSession.value.messages.at(-1).content).toBe('')

    await session.selectSession(firstId)
    expect(stream.loading.value).toBe(true)
    expect(stream.currentRequestId.value).toBe(firstRequestId)
    expect(session.currentSession.value.messages.at(-1).content).toContain('第一个会话仍在生成')
    endFirst({ requestId: firstRequestId, success: true, cancelled: false })
    expect(stream.loading.value).toBe(false)
    expect(session.currentSession.value.messages.at(-1)).toMatchObject({ role: 'assistant', isStreaming: false })
    expect(session.pendingStream.value).toHaveLength(1)

    await session.selectSession(secondId)
    expect(stream.loading.value).toBe(true)
    expect(stream.currentRequestId.value).toBe(secondRequestId)
  })

  it('persists the streaming assistant placeholder before the model responds', async () => {
    const { inputText, session, stream } = createChatSession()
    session.createNewChat()
    inputText.value = '保存占位'
    await stream.sendMessage()

    const saved = api.chatSaveSession.mock.calls.at(-1)?.[0]
    expect(saved.messages.at(-1)).toMatchObject({ role: 'assistant', isStreaming: true })
    expect(saved.messages.at(-1).id).toBe(session.currentSession.value.messages.at(-1).id)
  })

  it('truncates following messages and restarts from an edited user message', async () => {
    const { inputText, session, stream, editingMessageIndex } = createChatSession()
    session.createNewChat()
    const current = session.currentSession.value
    current.messages.push(
      { id: 'u1', role: 'user', content: '原始问题', attachments: [] },
      {
        id: 'a1',
        role: 'assistant',
        content: '原始回复',
        steps: [],
        usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150, cached_tokens: 0, calls: 1 }
      },
      { id: 'u2', role: 'user', content: '追问', attachments: [] }
    )
    current.usage = {
      prompt_tokens: 100,
      completion_tokens: 50,
      total_tokens: 150,
      cached_tokens: 0,
      calls: 1,
      estimated: false
    }
    current.context = { summary: '旧摘要', upToIndex: 2 }

    editingMessageIndex.value = 0
    inputText.value = '改写后的问题'
    await stream.sendMessage()

    expect(current.messages.slice(0, 2).map((m) => [m.role, m.content])).toEqual([
      ['user', '改写后的问题'],
      ['assistant', '']
    ])
    expect(current.messages).toHaveLength(2)
    expect(current.context).toBeUndefined()
    expect(current.usage.total_tokens).toBe(0)
    expect(current.usage.calls).toBe(0)
    expect(editingMessageIndex.value).toBe(null)
    const [history] = api.chatStream.mock.calls.at(-1)
    expect(history).toEqual([{ role: 'user', content: '改写后的问题' }])
  })

  it('keeps earlier messages when sending without edit mode', async () => {
    const { inputText, session, stream } = createChatSession()
    session.createNewChat()
    const current = session.currentSession.value
    current.messages.push(
      { id: 'u1', role: 'user', content: '第一问', attachments: [] },
      { id: 'a1', role: 'assistant', content: '第一答', steps: [] }
    )
    inputText.value = '第二问'
    await stream.sendMessage()

    expect(current.messages.map((m) => m.content)).toEqual(['第一问', '第一答', '第二问', ''])
    const [history] = api.chatStream.mock.calls.at(-1)
    expect(history).toEqual([
      { role: 'user', content: '第一问' },
      { role: 'assistant', content: '第一答' },
      { role: 'user', content: '第二问' }
    ])
  })

  it('updates tool steps from stream events without breaking on getters', async () => {
    const { inputText, session, stream } = createChatSession()
    session.createNewChat()
    inputText.value = '列出当前目录'
    await stream.sendMessage()

    const chunkListener = api.onChatStreamChunk.mock.calls.at(-1)[0]
    const requestId = stream.currentRequestId.value
    vi.useFakeTimers()
    chunkListener({ requestId, kind: 'tool_start', id: 'call-1', name: 'file-ops', arguments: '{}' })
    chunkListener({ requestId, kind: 'tool_end', id: 'call-1', name: 'file-ops', success: true, result: 'ok' })
    vi.advanceTimersByTime(48)
    vi.useRealTimers()

    const assistant = session.currentSession.value.messages.at(-1)
    expect(assistant.steps).toHaveLength(1)
    expect(assistant.steps[0]).toMatchObject({ status: 'success', statusText: '完成', result: 'ok' })
  })

  it('updates the live run phase from phase, thinking and content stream events', async () => {
    const { inputText, session, stream } = createChatSession()
    session.createNewChat()
    inputText.value = '测试运行状态'
    await stream.sendMessage()

    const chunkListener = api.onChatStreamChunk.mock.calls.at(-1)[0]
    const requestId = stream.currentRequestId.value
    vi.useFakeTimers()
    chunkListener({
      requestId,
      kind: 'phase',
      phase: 'planning',
      text: '正在分析任务并制定计划',
      iteration: 2
    })
    vi.advanceTimersByTime(48)
    expect(stream.runPhase.value).toMatchObject({ phase: 'planning', text: '正在分析任务并制定计划', iteration: 2 })

    chunkListener({ requestId, kind: 'thinking', text: 'thinking...' })
    vi.advanceTimersByTime(48)
    expect(stream.runPhase.value.phase).toBe('thinking')

    chunkListener({ requestId, kind: 'content', text: 'answer' })
    vi.advanceTimersByTime(48)
    vi.useRealTimers()
    expect(stream.runPhase.value.phase).toBe('streaming')
  })
})
