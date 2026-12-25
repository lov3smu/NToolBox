// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { useChatRail } from './useChatRail'
import { createDeferred } from '../../../../../../tests/helpers/lifecycleTracker'

const api = vi.hoisted(() => ({
  chatSearchMessages: vi.fn(),
  runTraceStats: vi.fn()
}))

const paneState = vi.hoisted(() => ({
  size: null as any,
  resizing: null as any,
  startResize: vi.fn(),
  onKeydown: vi.fn()
}))

vi.mock('@/ipc', () => api)
vi.mock('@/composables', () => ({
  syncChatAttention: vi.fn(),
  usePaneResize: () => paneState
}))

const mounted: any[] = []

function mountRail() {
  const sessions = ref<any[]>([])
  const currentSessionId = ref('')
  const sessionSearch = ref('')
  const showArchived = ref(false)
  const sessionMenu = ref(null)
  const collapsedGroups = ref<Record<string, any>>({})
  const viewState = ref<any>({})
  const pendingStream = ref<any[]>([])
  const pendingApprovals = ref<any[]>([])
  const workspaceMeta = ref<Record<string, any>>({})
  let result: ReturnType<typeof useChatRail>
  const wrapper = mount(
    defineComponent({
      setup() {
        result = useChatRail({
          sessions,
          currentSessionId,
          sessionSearch,
          showArchived,
          sessionMenu,
          collapsedGroups,
          viewState,
          persistViewState: vi.fn(),
          openGroupForSession: vi.fn(),
          pendingStream,
          pendingApprovals,
          workspaceMeta,
          workspaceName: vi.fn((value: string) => value),
          closeWorkspaceMenu: vi.fn(),
          router: { push: vi.fn() }
        })
        return () => h('div')
      }
    })
  )
  const entry = {
    result: result!,
    wrapper,
    sessionSearch,
    sessions,
    unmount: () => {
      wrapper.unmount()
      const index = mounted.indexOf(entry)
      if (index >= 0) mounted.splice(index, 1)
    }
  }
  mounted.push(entry)
  return entry
}

describe('useChatRail lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    paneState.size = ref(240)
    paneState.resizing = ref(false)
    api.chatSearchMessages.mockResolvedValue({ items: [] })
    api.runTraceStats.mockResolvedValue({ total: 0, byWorkspace: {} })
  })

  afterEach(() => {
    for (const entry of [...mounted]) entry.unmount()
    vi.useRealTimers()
  })

  it('clears the pending session search debounce on unmount', async () => {
    const entry = mountRail()
    entry.sessionSearch.value = 'abc'
    await nextTick()
    expect(vi.getTimerCount()).toBe(1)

    entry.unmount()
    expect(vi.getTimerCount()).toBe(0)
    await vi.advanceTimersByTimeAsync(300)
    expect(api.chatSearchMessages).not.toHaveBeenCalled()
  })

  it('ignores an in-flight search response after unmount', async () => {
    const result = createDeferred<any>()
    api.chatSearchMessages.mockReturnValue(result.promise)
    const entry = mountRail()
    entry.sessions.value = [{ id: 's1', title: 'Other', messages: [] }]
    entry.sessionSearch.value = 'abc'
    await nextTick()
    await vi.advanceTimersByTimeAsync(250)
    expect(api.chatSearchMessages).toHaveBeenCalledTimes(1)

    entry.unmount()
    result.resolve({ items: [{ sessionId: 's1', snippet: 'match' }] })
    await Promise.resolve()
    await Promise.resolve()
    expect(entry.result.filteredSessions.value).toHaveLength(0)
  })

  it('does not leave debounce timers across 50 mount/unmount cycles', async () => {
    for (let cycle = 0; cycle < 50; cycle += 1) {
      const entry = mountRail()
      entry.sessionSearch.value = 'abc'
      await nextTick()
      expect(vi.getTimerCount()).toBe(1)
      entry.unmount()
      expect(vi.getTimerCount()).toBe(0)
    }
    await vi.advanceTimersByTimeAsync(300)
    expect(api.chatSearchMessages).not.toHaveBeenCalled()
  })
})
