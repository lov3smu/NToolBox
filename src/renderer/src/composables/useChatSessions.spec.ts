import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, defineComponent, h, nextTick, ref } from 'vue'
import { useChatSessions } from '@/composables/useChatSessions'

// useChatSessions 内部使用 onMounted/onUnmounted，用无 DOM 渲染器挂载宿主组件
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
  chatMessagePage: vi.fn(),
  chatSaveSession: vi.fn(),
  chatSessionMetas: vi.fn(),
  chatImportSessions: vi.fn(),
  chatDeleteSession: vi.fn(),
  chatExportMarkdown: vi.fn(),
  onChatSessionsCleared: vi.fn(() => vi.fn())
}))

vi.mock('@/i18n', () => ({ t: (key) => key }))
vi.mock('@/ipc', () => api)

function mountSessions(overrides = {}) {
  const inputText = ref('')
  const attachments = ref([])
  const showSuccess = vi.fn()
  const showError = vi.fn()
  let result
  const app = renderer.createApp(
    defineComponent({
      setup() {
        result = useChatSessions({
          inputText,
          attachments,
          messagesContainer: ref(null),
          atBottom: ref(true),
          selectedProvider: ref('bailian'),
          selectedModel: ref('qwen-max'),
          applyProviderModels: vi.fn(),
          resizeInput: vi.fn(),
          openMemoryPage: vi.fn(),
          copyToClipboard: vi.fn(async () => true),
          openWorkspacePath: vi.fn(),
          showSuccess,
          showError,
          ...overrides
        })
        return () => h('div')
      }
    })
  )
  app.mount({})
  mountedApps.add(app)
  return {
    session: result,
    showSuccess,
    showError,
    unmount: () => {
      if (!mountedApps.delete(app)) return
      app.unmount()
    }
  }
}

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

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

function createUninitializedSession(id = 's1') {
  return {
    id,
    title: id,
    messages: [],
    messagesLoaded: false,
    messagesInitialized: false,
    messagesHasMore: false,
    messagesNextBeforeSeq: null,
    messagesTotal: 0,
    messagesLoading: false,
    messagesLoadingOlder: false,
    messagesStateVersion: 0,
    workspace: ''
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  const store = new Map()
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  }
  api.chatSessionMetas.mockResolvedValue([])
  api.chatMessagePage.mockResolvedValue({ items: [], total: 0, hasMore: false, nextBeforeSeq: null })
  api.chatSaveSession.mockResolvedValue(true)
  api.chatImportSessions.mockResolvedValue(0)
  api.chatDeleteSession.mockResolvedValue(true)
  api.chatExportMarkdown.mockResolvedValue({ success: true })
})

afterEach(() => {
  for (const app of [...mountedApps]) {
    mountedApps.delete(app)
    app.unmount()
  }
})

async function flush() {
  await Promise.resolve()
  await nextTick()
  await Promise.resolve()
}

describe('useChatSessions pagination', () => {
  it.each([100, 1000, 10000])('loads only the latest 60 messages first for %i-message sessions', async (total) => {
    const backend = createPageBackend(total)
    api.chatMessagePage.mockImplementation(backend.fn)
    api.chatSessionMetas.mockResolvedValue([{ id: 's1', title: '长会话' }])
    const { session } = mountSessions()
    session.loadViewState()
    await session.loadSessions()

    const current = session.currentSession.value
    expect(api.chatMessagePage).toHaveBeenCalledTimes(1)
    expect(api.chatMessagePage.mock.calls[0][0]).toMatchObject({ sessionId: 's1', limit: 60 })
    expect(api.chatMessagePage.mock.calls[0][0].beforeSeq).toBeUndefined()
    expect(current.messages).toHaveLength(60)
    expect(current.messages[0].id).toBe(`m-${total - 60}`)
    expect(current.messages.at(-1).id).toBe(`m-${total - 1}`)
    expect(current.messagesInitialized).toBe(true)
    expect(current.messagesLoaded).toBe(false)
    expect(current.messagesHasMore).toBe(true)
    expect(current.messagesNextBeforeSeq).toBe(total - 60)
    expect(session.messagesLoading.value).toBe(false)

    // 再次选中同一会话只补首批（若尚未初始化），不会自动拉全量
    await session.selectSession('s1')
    expect(api.chatMessagePage).toHaveBeenCalledTimes(1)
    expect(current.messages).toHaveLength(60)
  })

  it('loads older pages with the history cursor and marks complete only at the end', async () => {
    const backend = createPageBackend(130)
    api.chatMessagePage.mockImplementation(backend.fn)
    api.chatSessionMetas.mockResolvedValue([{ id: 's1' }])
    const { session, showError } = mountSessions()
    session.loadViewState()
    await session.loadSessions()
    const current = session.currentSession.value

    expect(await session.loadOlderMessages(current)).toBe(true)
    expect(api.chatMessagePage).toHaveBeenCalledTimes(2)
    expect(api.chatMessagePage.mock.calls[1][0]).toMatchObject({ sessionId: 's1', limit: 60, beforeSeq: 70 })
    expect(current.messages).toHaveLength(120)
    expect(current.messages[0].id).toBe('m-10')
    expect(current.messages.at(-1).id).toBe('m-129')
    expect(current.messagesNextBeforeSeq).toBe(10)
    expect(current.messagesHasMore).toBe(true)
    expect(current.messagesLoaded).toBe(false)
    expect(current.messagesLoadingOlder).toBe(false)

    expect(await session.loadOlderMessages(current)).toBe(true)
    expect(api.chatMessagePage.mock.calls[2][0]).toMatchObject({ sessionId: 's1', limit: 60, beforeSeq: 10 })
    expect(current.messages).toHaveLength(130)
    expect(current.messages[0].id).toBe('m-0')
    expect(current.messagesLoaded).toBe(true)
    expect(current.messagesHasMore).toBe(false)
    expect(current.messagesNextBeforeSeq).toBeNull()

    expect(await session.loadOlderMessages(current)).toBe(false)
    expect(api.chatMessagePage).toHaveBeenCalledTimes(3)
    expect(showError).not.toHaveBeenCalled()
  })

  it('keeps loaded messages after an older-page failure and retries the same cursor', async () => {
    const backend = createPageBackend(130)
    let failNext = true
    api.chatMessagePage.mockImplementation(async (request) => {
      if (failNext && request.beforeSeq !== undefined) {
        failNext = false
        throw new Error('network')
      }
      return backend.fn(request)
    })
    api.chatSessionMetas.mockResolvedValue([{ id: 's1' }])
    const { session, showError } = mountSessions()
    session.loadViewState()
    await session.loadSessions()
    const current = session.currentSession.value

    expect(await session.loadOlderMessages(current)).toBe(false)
    expect(showError).toHaveBeenCalledTimes(1)
    expect(current.messages).toHaveLength(60)
    expect(current.messages[0].id).toBe('m-70')
    expect(current.messagesNextBeforeSeq).toBe(70)
    expect(current.messagesHasMore).toBe(true)
    expect(current.messagesLoaded).toBe(false)
    expect(current.messagesLoadingOlder).toBe(false)

    expect(await session.loadOlderMessages(current)).toBe(true)
    expect(showError).toHaveBeenCalledTimes(1)
    expect(current.messages).toHaveLength(120)
    expect(current.messages[0].id).toBe('m-10')
  })

  it('rejects a non-advancing cursor or empty older page without changing the window', async () => {
    const backend = createPageBackend(130)
    let mode = 'cursor'
    api.chatMessagePage.mockImplementation(async (request) => {
      if (request.beforeSeq === undefined) return backend.fn(request)
      if (mode === 'cursor') {
        return {
          items: [{ seq: 69, message: { id: 'x', role: 'user', content: 'x' } }],
          total: 130,
          hasMore: true,
          nextBeforeSeq: 70
        }
      }
      return { items: [], total: 130, hasMore: false, nextBeforeSeq: 0 }
    })
    api.chatSessionMetas.mockResolvedValue([{ id: 's1' }])
    const { session, showError } = mountSessions()
    session.loadViewState()
    await session.loadSessions()
    const current = session.currentSession.value

    expect(await session.loadOlderMessages(current)).toBe(false)
    expect(showError).toHaveBeenCalledTimes(1)
    expect(current.messages).toHaveLength(60)
    expect(current.messages[0].id).toBe('m-70')
    expect(current.messagesNextBeforeSeq).toBe(70)
    expect(current.messagesLoaded).toBe(false)
    expect(current.messagesLoadingOlder).toBe(false)

    mode = 'empty'
    expect(await session.loadOlderMessages(current)).toBe(false)
    expect(showError).toHaveBeenCalledTimes(2)
    expect(current.messages).toHaveLength(60)
    expect(current.messagesNextBeforeSeq).toBe(70)
    expect(current.messagesLoaded).toBe(false)
  })

  it('retries the first page after an initial load failure', async () => {
    const backend = createPageBackend(100)
    api.chatMessagePage.mockRejectedValueOnce(new Error('boom')).mockImplementation(backend.fn)
    api.chatSessionMetas.mockResolvedValue([{ id: 's1' }])
    const { session, showError } = mountSessions()
    session.loadViewState()
    await session.loadSessions()
    const current = session.currentSession.value

    expect(showError).toHaveBeenCalledTimes(1)
    expect(current.messages).toEqual([])
    expect(current.messagesInitialized).toBe(false)
    expect(current.messagesLoaded).toBe(false)
    expect(session.messagesLoading.value).toBe(false)

    await session.selectSession('s1')
    expect(api.chatMessagePage).toHaveBeenCalledTimes(2)
    expect(current.messages).toHaveLength(60)
    expect(current.messagesInitialized).toBe(true)
    expect(current.messagesLoaded).toBe(false)
    expect(showError).toHaveBeenCalledTimes(1)
  })
})

describe('useChatSessions full-history loading', () => {
  it('fills the remaining history with 200-message pages from the initial window', async () => {
    const backend = createPageBackend(1000)
    api.chatMessagePage.mockImplementation(backend.fn)
    api.chatSessionMetas.mockResolvedValue([{ id: 's1' }])
    const { session } = mountSessions()
    session.loadViewState()
    await session.loadSessions()
    const current = session.currentSession.value

    expect(await session.ensureSessionMessages(current)).toBe(true)
    expect(current.messages).toHaveLength(1000)
    expect(current.messages[0].id).toBe('m-0')
    expect(current.messages.at(-1).id).toBe('m-999')
    expect(current.messagesLoaded).toBe(true)
    expect(current.messagesInitialized).toBe(true)
    expect(current.messagesHasMore).toBe(false)
    expect(current.messagesNextBeforeSeq).toBeNull()

    const calls = api.chatMessagePage.mock.calls.map((call) => call[0])
    expect(calls).toHaveLength(1 + Math.ceil((1000 - 60) / 200))
    expect(calls[0].limit).toBe(60)
    expect(calls.slice(1).every((call) => call.limit === 200)).toBe(true)
    const cursors = calls.slice(1).map((call) => call.beforeSeq)
    for (let index = 1; index < cursors.length; index += 1) {
      expect(cursors[index]).toBeLessThan(cursors[index - 1])
    }
  })

  it('loads a session that never had an initial page with 200-message pages', async () => {
    const backend = createPageBackend(500)
    api.chatMessagePage.mockImplementation(backend.fn)
    const { session } = mountSessions()
    const target = createUninitializedSession('s1')
    session.sessions.value.push(target)

    expect(await session.ensureSessionMessages(target)).toBe(true)
    expect(target.messages).toHaveLength(500)
    expect(target.messages[0].id).toBe('m-0')
    expect(target.messagesLoaded).toBe(true)
    expect(api.chatMessagePage).toHaveBeenCalledTimes(Math.ceil(500 / 200))
    expect(api.chatMessagePage.mock.calls.every((call) => call[0].limit === 200)).toBe(true)
    expect(api.chatMessagePage.mock.calls[0][0].beforeSeq).toBeUndefined()
  })

  it('loads more than 40,000 messages instead of stopping at 200 pages', async () => {
    const total = 40001
    const backend = createPageBackend(total)
    api.chatMessagePage.mockImplementation(backend.fn)
    const { session } = mountSessions()
    const target = createUninitializedSession('s1')
    session.sessions.value.push(target)

    expect(await session.ensureSessionMessages(target)).toBe(true)
    expect(target.messages).toHaveLength(total)
    expect(target.messages[0].id).toBe('m-0')
    expect(target.messages.at(-1).id).toBe(`m-${total - 1}`)
    expect(target.messagesLoaded).toBe(true)
    expect(api.chatMessagePage).toHaveBeenCalledTimes(Math.ceil(total / 200))
    expect(api.chatMessagePage.mock.calls.every((call) => call[0].limit === 200)).toBe(true)
  })

  it('does not mark complete when full loading fails or the cursor stops advancing', async () => {
    const backend = createPageBackend(1000)
    let mode = 'fail'
    api.chatMessagePage.mockImplementation(async (request) => {
      if (request.limit === 60) return backend.fn(request)
      if (mode === 'fail') {
        mode = 'cursor'
        throw new Error('network')
      }
      if (mode === 'cursor') {
        mode = 'empty'
        return {
          items: [{ seq: 939, message: { id: 'x', role: 'user', content: 'x' } }],
          total: 1000,
          hasMore: true,
          nextBeforeSeq: request.beforeSeq
        }
      }
      if (mode === 'ok') return backend.fn(request)
      return { items: [], total: 1000, hasMore: false, nextBeforeSeq: 0 }
    })
    api.chatSessionMetas.mockResolvedValue([{ id: 's1' }])
    const { session, showError } = mountSessions()
    session.loadViewState()
    await session.loadSessions()
    const current = session.currentSession.value

    expect(await session.ensureSessionMessages(current)).toBe(false)
    expect(showError).toHaveBeenCalledTimes(1)
    expect(current.messages).toHaveLength(60)
    expect(current.messages[0].id).toBe('m-940')
    expect(current.messagesLoaded).toBe(false)
    expect(current.messagesHasMore).toBe(true)
    expect(current.messagesNextBeforeSeq).toBe(940)
    expect(current.messagesPromise).toBeUndefined()

    expect(await session.ensureSessionMessages(current)).toBe(false)
    expect(showError).toHaveBeenCalledTimes(2)
    expect(current.messages).toHaveLength(60)
    expect(current.messagesLoaded).toBe(false)
    expect(current.messagesNextBeforeSeq).toBe(940)
    expect(current.messagesPromise).toBeUndefined()

    expect(await session.ensureSessionMessages(current)).toBe(false)
    expect(showError).toHaveBeenCalledTimes(3)
    expect(current.messages).toHaveLength(60)
    expect(current.messagesLoaded).toBe(false)
    expect(current.messagesPromise).toBeUndefined()

    // 恢复正常分页后仍可完整加载
    mode = 'ok'
    expect(await session.ensureSessionMessages(current)).toBe(true)
    expect(current.messages).toHaveLength(1000)
    expect(current.messagesLoaded).toBe(true)
  })

  it('marks truncated >40,000 data incomplete when the cursor is invalid', async () => {
    const total = 40001
    const backend = createPageBackend(total)
    let requests = 0
    api.chatMessagePage.mockImplementation(async (request) => {
      requests += 1
      const result = await backend.fn(request)
      if (requests === 201) return { ...result, hasMore: true, nextBeforeSeq: request.beforeSeq }
      return result
    })
    const { session, showError } = mountSessions()
    const target = createUninitializedSession('s1')
    session.sessions.value.push(target)

    expect(await session.ensureSessionMessages(target)).toBe(false)
    expect(showError).toHaveBeenCalledTimes(1)
    expect(requests).toBe(201)
    expect(target.messages).toEqual([])
    expect(target.messagesLoaded).toBe(false)
    expect(target.messagesInitialized).toBe(false)
  })
})

describe('useChatSessions save safety', () => {
  it('never sends a partial message array to chatSaveSession', async () => {
    const backend = createPageBackend(100)
    api.chatMessagePage.mockImplementation(backend.fn)
    api.chatSessionMetas.mockResolvedValue([{ id: 's1' }])
    const { session } = mountSessions()
    session.loadViewState()
    await session.loadSessions()
    const current = session.currentSession.value

    current.title = '仅保存标题'
    current.pinned = true
    current.updatedAt = 123
    await session.saveSessions('s1')
    const partialPayload = api.chatSaveSession.mock.calls[0][0]
    expect(partialPayload.title).toBe('仅保存标题')
    expect(partialPayload.pinned).toBe(true)
    expect(partialPayload.messages).toBeUndefined()
    expect(Object.prototype.hasOwnProperty.call(partialPayload, 'messages')).toBe(false)
    expect(partialPayload.messagesInitialized).toBeUndefined()
    expect(partialPayload.messagesHasMore).toBeUndefined()
    expect(partialPayload.messagesNextBeforeSeq).toBeUndefined()
    expect(partialPayload.messagesInitialLoad).toBeUndefined()
    expect(partialPayload.messagesPromise).toBeUndefined()
    expect(current.messages).toHaveLength(60)

    expect(await session.ensureSessionMessages(current)).toBe(true)
    current.title = '完整历史'
    await session.saveSessions('s1')
    const completePayload = api.chatSaveSession.mock.calls[1][0]
    expect(completePayload.title).toBe('完整历史')
    expect(completePayload.messages).toHaveLength(100)
    expect(completePayload.messages[0].id).toBe('m-0')
  })
})

describe('useChatSessions lifecycle', () => {
  it('does not populate sessions or request messages when unmounted before metadata resolves', async () => {
    const deferred = createDeferred()
    api.chatSessionMetas.mockReturnValueOnce(deferred.promise)
    const { session, showError, unmount } = mountSessions()
    session.loadViewState()
    const loading = session.loadSessions()
    await vi.waitFor(() => expect(api.chatSessionMetas).toHaveBeenCalledTimes(1))

    unmount()
    deferred.resolve([{ id: 's1' }])
    await loading
    await flush()

    expect(api.chatMessagePage).not.toHaveBeenCalled()
    expect(session.sessions.value).toEqual([])
    expect(showError).not.toHaveBeenCalled()
  })

  it('discards the first page when unmounted while it is in flight', async () => {
    const deferred = createDeferred()
    api.chatMessagePage.mockReturnValueOnce(deferred.promise)
    api.chatSessionMetas.mockResolvedValue([{ id: 's1' }])
    const { session, showError, unmount } = mountSessions()
    session.loadViewState()
    const loading = session.loadSessions()
    await vi.waitFor(() => expect(api.chatMessagePage).toHaveBeenCalledTimes(1))
    const current = session.sessions.value[0]

    unmount()
    deferred.resolve({
      items: [{ seq: 0, message: { id: 'm-0', role: 'user', content: 'msg' } }],
      total: 1,
      hasMore: false,
      nextBeforeSeq: 0
    })
    await loading
    await flush()

    expect(api.chatMessagePage).toHaveBeenCalledTimes(1)
    expect(current.messages).toEqual([])
    expect(current.messagesInitialized).toBe(false)
    expect(current.messagesLoaded).toBe(false)
    expect(showError).not.toHaveBeenCalled()
  })

  it('discards an in-flight first page after switching sessions', async () => {
    const backend = createPageBackend(130)
    const pending: any[] = []
    api.chatMessagePage.mockImplementation(
      (request) =>
        new Promise((resolve, reject) => {
          pending.push({ request, resolve, reject })
        })
    )
    api.chatSessionMetas.mockResolvedValue([{ id: 's1' }, { id: 's2' }])
    const { session, showError } = mountSessions()
    session.loadViewState()
    const loading = session.loadSessions()
    await vi.waitFor(() => expect(pending).toHaveLength(1))
    const first = session.sessions.value.find((item) => item.id === 's1')
    const second = session.sessions.value.find((item) => item.id === 's2')

    const selecting = session.selectSession('s2')
    await vi.waitFor(() => expect(pending).toHaveLength(2))
    const secondResult = await backend.fn(pending[1].request)
    pending[1].resolve(secondResult)
    await selecting
    const firstResult = await backend.fn(pending[0].request)
    pending[0].resolve(firstResult)
    await loading
    await flush()

    expect(second.messages).toHaveLength(60)
    expect(second.messagesInitialized).toBe(true)
    expect(second.messagesLoaded).toBe(false)
    expect(second.messagesHasMore).toBe(true)
    expect(first.messages).toEqual([])
    expect(first.messagesInitialized).toBe(false)
    expect(first.messagesLoaded).toBe(false)
    expect(first.messagesHasMore).toBe(false)
    expect(showError).not.toHaveBeenCalled()
    expect(api.chatMessagePage).toHaveBeenCalledTimes(2)
  })

  it('stops explicit full loading after unmount without writing state or notifying', async () => {
    const backend = createPageBackend(1000)
    let fullResolve: any = null
    api.chatMessagePage.mockImplementation((request) => {
      if (request.limit === 60) return backend.fn(request)
      return new Promise((resolve) => {
        fullResolve = resolve
      })
    })
    api.chatSessionMetas.mockResolvedValue([{ id: 's1' }])
    const { session, showError, unmount } = mountSessions()
    session.loadViewState()
    await session.loadSessions()
    const current = session.currentSession.value

    const ensuring = session.ensureSessionMessages(current)
    await vi.waitFor(() => expect(typeof fullResolve).toBe('function'))
    const request = api.chatMessagePage.mock.calls.at(-1)[0]
    unmount()
    fullResolve(await backend.fn(request))
    expect(await ensuring).toBe(false)
    await flush()

    expect(api.chatMessagePage).toHaveBeenCalledTimes(2)
    expect(current.messages).toHaveLength(60)
    expect(current.messages[0].id).toBe('m-940')
    expect(current.messagesInitialized).toBe(true)
    expect(current.messagesLoaded).toBe(false)
    expect(current.messagesHasMore).toBe(true)
    expect(current.messagesNextBeforeSeq).toBe(940)
    expect(showError).not.toHaveBeenCalled()
  })
})
