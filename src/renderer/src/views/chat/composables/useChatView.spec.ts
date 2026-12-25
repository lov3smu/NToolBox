// @vitest-environment jsdom
/* eslint-disable vue/one-component-per-file */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { KeepAlive, defineComponent, h, nextTick, reactive, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { useChatView } from './useChatView'
import { createDeferred, createListenerTracker } from '../../../../../../tests/helpers/lifecycleTracker'

const state = vi.hoisted(() => ({
  route: null as any,
  router: null as any,
  config: null as any,
  showSuccess: null as any,
  showError: null as any,
  sendReceiver: null as any,
  providersApi: null as any,
  composerApi: null as any,
  messageListApi: null as any,
  sessionsApi: null as any,
  contextApi: null as any,
  workspaceApi: null as any,
  railApi: null as any,
  usageApi: null as any,
  streamApi: null as any
}))

vi.mock('vue-router', () => ({
  useRoute: () => state.route,
  useRouter: () => state.router
}))

vi.mock('@/ipc', () => ({
  openSettings: vi.fn(),
  workspaceOpen: vi.fn()
}))

vi.mock('@/utils/clipboard', () => ({
  copyToClipboard: vi.fn(async () => true)
}))

vi.mock('@/composables', () => ({
  SPLIT_SECONDARY_KEY: 'split-secondary',
  useConfig: () => ({ config: state.config }),
  useChatSessions: () => state.sessionsApi,
  useChatStream: () => state.streamApi,
  useChatUsage: () => state.usageApi,
  useSendReceiver: (...args: any[]) => state.sendReceiver(...args),
  useToast: () => ({ showSuccess: state.showSuccess, showError: state.showError })
}))

vi.mock('./useChatProviders', () => ({ useChatProviders: () => state.providersApi }))
vi.mock('./useChatComposer', () => ({ useChatComposer: () => state.composerApi }))
vi.mock('./useChatMessageList', () => ({ useChatMessageList: () => state.messageListApi }))
vi.mock('./useChatContextPanel', () => ({ useChatContextPanel: () => state.contextApi }))
vi.mock('./useChatWorkspace', () => ({ useChatWorkspace: () => state.workspaceApi }))
vi.mock('./useChatRail', () => ({ useChatRail: () => state.railApi }))

function createChatStubs() {
  const sessionMenu = ref(null)
  const deleteTarget = ref(null)
  const railMoreOpen = ref(false)
  const workspaceMenu = ref(null)
  const workspaceDeleteTarget = ref(null)
  const workspaceDialogOpen = ref(false)
  const contextPanelOpen = ref(false)
  const sessionSearch = ref('')
  const sessionSearchOpen = ref(false)
  const suppressAutoScroll = ref(false)
  const pendingStream = ref<any[]>([])
  const editingSessionId = ref('')
  const usageDetail = ref('')
  const attachMenuOpen = ref(false)
  const commandMenuOpen = ref(false)
  const modelMenuOpen = ref(false)
  const chatTab = ref('chat')
  const loading = ref(false)
  const sessionLoading = ref(false)
  const currentRequestId = ref('')
  const runDeadline = ref<any>(null)
  const runElapsedMs = ref(0)
  const runPhase = ref('idle')
  const questions = ref<any[]>([])
  const questionList = ref(null)
  const messagesContainer = ref(null)
  const atBottom = ref(true)
  const currentMessages = ref<any[]>([])
  const pendingApprovals = ref<any[]>([])
  const currentSession = ref<any>(null)
  const currentSessionId = ref('')
  const sessions = ref<any[]>([])
  const inputText = ref('')
  const attachments = ref<any[]>([])
  const editingMessageIndex = ref<number | null>(null)
  const inputRef = ref(null)
  const workspaceMeta = ref<Record<string, any>>({})
  const viewState = ref<any>({})
  const showArchived = ref(false)
  const collapsedGroups = ref<Record<string, any>>({})
  const filteredSessions = ref<any[]>([])
  const contextWindowSize = ref(1000)

  const sessionsApi = {
    sessions,
    currentSession,
    currentSessionId,
    sessionSearch,
    sessionSearchOpen,
    pendingStream,
    viewState,
    showArchived,
    collapsedGroups,
    editingSessionId,
    deleteTarget,
    railMoreOpen,
    sessionMenu,
    contextPanelOpen,
    suppressAutoScroll,
    loadViewState: vi.fn(),
    loadSessions: vi.fn(() => Promise.resolve()),
    recoverStreamState: vi.fn(() => Promise.resolve()),
    saveDraft: vi.fn(),
    saveScroll: vi.fn(),
    saveSessions: vi.fn(),
    generateId: vi.fn(() => 'session-id'),
    scheduleDraftSave: vi.fn(),
    scheduleScrollSave: vi.fn(),
    applyDraft: vi.fn(),
    restoreScroll: vi.fn(),
    selectSession: vi.fn(),
    createNewChat: vi.fn(),
    persistViewState: vi.fn(),
    openGroupForSession: vi.fn(),
    toggleSessionSearch: vi.fn(),
    finishMessageTiming: vi.fn(),
    ensureSessionMessages: vi.fn(() => Promise.resolve()),
    loadOlderMessages: vi.fn(() => Promise.resolve(true)),
    markStreamInterrupted: vi.fn(),
    clearDraft: vi.fn()
  }

  const providersApi = {
    hasCurrentApiKey: ref(true),
    modelSupportsImage: ref(false),
    selectedModelInfo: ref<any>(null),
    selectedProvider: ref('provider'),
    selectedModel: ref('model'),
    currentProvider: ref({ name: 'provider' }),
    modelSupportsThinking: ref(false),
    thinkingMode: ref('auto'),
    approvalMode: ref('auto'),
    compressThreshold: ref(0.7),
    compressKeepRecent: ref(6),
    modelMenuOpen,
    applyProviderModels: vi.fn(),
    closeModelMenu: vi.fn(),
    loadProviders: vi.fn()
  }

  const composerApi = {
    inputText,
    attachments,
    editingMessageIndex,
    inputRef,
    attachMenuOpen,
    commandMenuOpen,
    cancelEditMessage: vi.fn(),
    resizeInput: vi.fn(),
    closePlusMenu: vi.fn(),
    receiveSendImage: vi.fn()
  }

  const messageListApi = {
    currentMessages,
    questions,
    questionList,
    messagesContainer,
    messageListRef: ref<any>(null),
    atBottom,
    pendingApprovals,
    scrollToBottom: vi.fn(),
    followBottom: vi.fn(),
    revealMessage: vi.fn()
  }

  const contextApi = {
    toggleContextPanel: vi.fn(),
    loadContextState: vi.fn(),
    forgetWorkspaceContext: vi.fn()
  }

  const workspaceApi = {
    workspaceMeta,
    workspaceMenu,
    workspaceDeleteTarget,
    workspaceDialogOpen,
    workspaceLabel: vi.fn((value: string) => value),
    workspaceName: vi.fn((value: string) => value),
    onWorkspaceDialogKey: vi.fn(),
    loadWorkspaceMeta: vi.fn(),
    refreshWorkspaceInfo: vi.fn(),
    closeWorkspaceMenu: vi.fn()
  }

  const railApi = {
    filteredSessions,
    refreshRunStats: vi.fn(),
    closeWorkspaceMenu: vi.fn()
  }

  const usageApi = {
    usageDetail,
    contextWindowSize
  }

  const streamApi = {
    loading,
    sessionLoading,
    chatTab,
    runDeadline,
    runElapsedMs,
    runPhase,
    currentRequestId,
    resumePendingStream: vi.fn(),
    stopResponse: vi.fn(),
    switchChatTab: vi.fn(),
    sendMessage: vi.fn(),
    continueRun: vi.fn()
  }

  return {
    route: reactive({ query: {} as Record<string, any>, path: '/chat' }),
    router: { replace: vi.fn(async () => undefined), push: vi.fn(async () => undefined) },
    config: ref({}),
    showSuccess: vi.fn(),
    showError: vi.fn(),
    sendReceiver: vi.fn(),
    sessionsApi,
    providersApi,
    composerApi,
    messageListApi,
    contextApi,
    workspaceApi,
    railApi,
    usageApi,
    streamApi
  }
}

const ChatHost = defineComponent({
  name: 'ChatHost',
  setup() {
    useChatView()
    return () => h('div')
  }
})

let stubs: ReturnType<typeof createChatStubs>
let listeners: ReturnType<typeof createListenerTracker>
const activeWrappers = new Set<any>()

function mountWithTracker(component: any = ChatHost) {
  const wrapper = mount(component)
  activeWrappers.add(wrapper)
  return {
    wrapper,
    unmount: () => {
      if (!activeWrappers.delete(wrapper)) return
      wrapper.unmount()
    }
  }
}

describe('useChatView lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    stubs = createChatStubs()
    Object.assign(state, stubs)
    listeners = createListenerTracker()
    listeners.install()
  })

  afterEach(() => {
    for (const wrapper of [...activeWrappers]) wrapper.unmount()
    activeWrappers.clear()
    listeners.restore()
  })

  it('does not bind document listeners or resume streams when unmounted during loadSessions', async () => {
    const baseline = listeners.snapshot()
    const load = createDeferred<void>()
    stubs.sessionsApi.loadSessions.mockReturnValue(load.promise)

    const { unmount } = mountWithTracker(ChatHost)
    await flushPromises()
    expect(stubs.sessionsApi.loadSessions).toHaveBeenCalledTimes(1)

    unmount()
    load.resolve(undefined)
    await flushPromises()
    await nextTick()
    await flushPromises()

    expect(stubs.sessionsApi.recoverStreamState).not.toHaveBeenCalled()
    expect(stubs.streamApi.resumePendingStream).not.toHaveBeenCalled()
    expect(listeners.snapshot()).toEqual(baseline)
  })

  it('does not bind document listeners or resume streams when unmounted during recoverStreamState', async () => {
    const baseline = listeners.snapshot()
    const recover = createDeferred<void>()
    stubs.sessionsApi.recoverStreamState.mockReturnValue(recover.promise)

    const { unmount } = mountWithTracker(ChatHost)
    await vi.waitFor(() => expect(stubs.sessionsApi.recoverStreamState).toHaveBeenCalledTimes(1))

    unmount()
    recover.resolve(undefined)
    await flushPromises()
    await nextTick()
    await flushPromises()

    expect(stubs.streamApi.resumePendingStream).not.toHaveBeenCalled()
    expect(listeners.snapshot()).toEqual(baseline)
  })

  it('does not bind listeners while deactivated during mount and binds again on activation', async () => {
    const baseline = listeners.snapshot()
    const load = createDeferred<void>()
    stubs.sessionsApi.loadSessions.mockReturnValue(load.promise)
    const visible = ref(true)
    const Root = defineComponent({
      setup() {
        return () =>
          h(KeepAlive, null, {
            default: () => (visible.value ? h(ChatHost) : h('div'))
          })
      }
    })

    const { unmount } = mountWithTracker(Root)
    await flushPromises()
    visible.value = false
    await nextTick()

    load.resolve(undefined)
    await flushPromises()
    await nextTick()
    await flushPromises()
    expect(listeners.snapshot()).toEqual(baseline)

    visible.value = true
    await nextTick()
    expect(listeners.snapshot().document).toBe(3)

    for (let cycle = 0; cycle < 50; cycle += 1) {
      visible.value = false
      await nextTick()
      expect(listeners.snapshot()).toEqual(baseline)
      visible.value = true
      await nextTick()
      expect(listeners.snapshot().document).toBe(3)
    }

    unmount()
    expect(listeners.snapshot()).toEqual(baseline)
  })

  it('returns document listeners to baseline across 50 mount/unmount cycles', async () => {
    const baseline = listeners.snapshot()

    for (let cycle = 0; cycle < 50; cycle += 1) {
      const { unmount } = mountWithTracker(ChatHost)
      await flushPromises()
      await nextTick()
      expect(listeners.snapshot().document).toBe(3)
      unmount()
      expect(listeners.snapshot()).toEqual(baseline)
    }
    expect(stubs.sessionsApi.loadSessions).toHaveBeenCalledTimes(50)
  })

  it('ignores foreign route queries while kept alive and still consumes chat queries', async () => {
    const { unmount } = mountWithTracker(ChatHost)
    await flushPromises()
    stubs.streamApi.switchChatTab.mockClear()
    stubs.router.replace.mockClear()

    stubs.route.path = '/dev-toolbox'
    stubs.route.query = { tab: 'color' }
    await nextTick()
    await flushPromises()

    expect(stubs.streamApi.switchChatTab).not.toHaveBeenCalled()
    expect(stubs.router.replace).not.toHaveBeenCalled()

    stubs.route.path = '/chat'
    stubs.route.query = { tab: 'memory' }
    await nextTick()
    await flushPromises()

    expect(stubs.streamApi.switchChatTab).toHaveBeenCalledWith('memory')
    expect(stubs.router.replace).toHaveBeenCalledWith({ path: '/chat', query: {} })
    unmount()
  })

  it('loads an older page through the session and reveals it in the message list', async () => {
    stubs.sessionsApi.currentSession.value = { id: 's1' }
    const revealEarlier = vi.fn()
    stubs.messageListApi.messageListRef.value = { revealEarlier }
    const loadOlderMessages = vi.fn(async () => true)
    stubs.sessionsApi.loadOlderMessages = loadOlderMessages
    let api
    const Host = defineComponent({
      setup() {
        api = useChatView()
        return () => h('div')
      }
    })
    const { unmount } = mountWithTracker(Host)
    await flushPromises()

    await api.loadEarlierMessages()

    expect(loadOlderMessages).toHaveBeenCalledWith(stubs.sessionsApi.currentSession.value)
    expect(revealEarlier).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('follows assistant updates without forcing scroll and forces scroll for new user messages', async () => {
    const { unmount } = mountWithTracker(ChatHost)
    await flushPromises()
    const { currentMessages, followBottom, scrollToBottom, atBottom } = stubs.messageListApi
    const { suppressAutoScroll } = stubs.sessionsApi
    suppressAutoScroll.value = false
    atBottom.value = true
    followBottom.mockClear()
    scrollToBottom.mockClear()

    currentMessages.value = [{ id: 'a1', role: 'assistant', content: 'a' }]
    await nextTick()
    expect(followBottom).toHaveBeenCalledTimes(1)
    expect(scrollToBottom).not.toHaveBeenCalled()

    currentMessages.value = [{ id: 'a1', role: 'assistant', content: 'ab' }]
    await nextTick()
    expect(followBottom).toHaveBeenCalledTimes(2)

    atBottom.value = false
    currentMessages.value = [{ id: 'a1', role: 'assistant', content: 'abc' }]
    await nextTick()
    expect(followBottom).toHaveBeenCalledTimes(3)
    expect(scrollToBottom).not.toHaveBeenCalled()

    currentMessages.value = [...currentMessages.value, { id: 'u1', role: 'user', content: '新问题' }]
    await nextTick()
    expect(scrollToBottom).toHaveBeenCalledTimes(1)

    suppressAutoScroll.value = true
    currentMessages.value = [...currentMessages.value, { id: 'a2', role: 'assistant', content: '回复' }]
    await nextTick()
    expect(followBottom).toHaveBeenCalledTimes(3)
    expect(scrollToBottom).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('does not close chat menus when clicking inside a teleported setting picker panel', async () => {
    mountWithTracker(ChatHost)
    await flushPromises()
    const panel = document.createElement('div')
    panel.className = 'setting-combo-panel'
    const option = document.createElement('button')
    panel.appendChild(option)
    document.body.appendChild(panel)

    option.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(stubs.composerApi.closePlusMenu).not.toHaveBeenCalled()
    expect(stubs.providersApi.closeModelMenu).not.toHaveBeenCalled()
    expect(stubs.sessionsApi.railMoreOpen.value).toBe(false)
    expect(stubs.sessionsApi.sessionMenu.value).toBeNull()

    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(stubs.composerApi.closePlusMenu).toHaveBeenCalledTimes(1)
    expect(stubs.providersApi.closeModelMenu).toHaveBeenCalledTimes(1)
    panel.remove()
  })
})
