// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { CLIPBOARD_RENDER_BATCH, useClipboardHistory } from './useClipboardHistory'
import { createDeferred, createIpcSubscriptionTracker } from '../../../../../tests/helpers/lifecycleTracker'

const api = vi.hoisted(() => ({
  clipboardHistory: vi.fn(),
  onClipboardChanged: vi.fn()
}))

vi.mock('@/ipc', () => api)

const mounted: Array<{ unmount: () => void }> = []

function mountHistory({ initSnippets = vi.fn(async () => undefined), snippets = ref([]) } = {}) {
  let result: ReturnType<typeof useClipboardHistory>
  const wrapper = mount(
    defineComponent({
      setup() {
        result = useClipboardHistory({ snippets, initSnippets })
        return () => h('div')
      }
    })
  )
  mounted.push(wrapper)
  return { result: result!, wrapper }
}

function makeEntries(
  count: number,
  {
    prefix = 'entry',
    pinned = () => false,
    text
  }: { prefix?: string; pinned?: (_index: number) => boolean; text?: (_index: number) => string } = {}
) {
  return Array.from({ length: count }, (_, index) => ({
    id: `${prefix}-${index}`,
    type: 'text',
    text: text ? text(index) : `${prefix} text ${index}`,
    pinned: pinned(index),
    updatedAt: count - index
  }))
}

async function mountWithEntries(entries: any[], options: Parameters<typeof mountHistory>[0] = {}) {
  api.clipboardHistory.mockResolvedValue({ entries, paused: false })
  const mountedHistory = mountHistory(options)
  await flushPromises()
  return mountedHistory
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  api.clipboardHistory.mockReset()
  api.onClipboardChanged.mockReset()
  api.clipboardHistory.mockResolvedValue({ entries: [], paused: false })
  api.onClipboardChanged.mockReturnValue(vi.fn())
})

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  vi.useRealTimers()
})

describe('useClipboardHistory lifecycle', () => {
  it('registers no listener or clock when unmounted before the async load resolves', async () => {
    const init = createDeferred<void>()
    const history = createDeferred<{ entries: any[]; paused: boolean }>()
    const initSnippets = vi.fn(() => init.promise)
    api.clipboardHistory.mockReturnValue(history.promise)

    const { wrapper } = mountHistory({ initSnippets })
    await flushPromises()
    expect(initSnippets).toHaveBeenCalledTimes(1)

    wrapper.unmount()
    mounted.pop()
    init.resolve(undefined)
    await flushPromises()
    history.resolve({ entries: [], paused: false })
    await flushPromises()

    expect(api.onClipboardChanged).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('returns listeners and the clock to baseline across 50 mount/unmount cycles', async () => {
    const subscriptions = createIpcSubscriptionTracker()
    api.onClipboardChanged.mockImplementation(subscriptions.handler('onClipboardChanged'))

    for (let cycle = 0; cycle < 50; cycle += 1) {
      const { wrapper } = mountHistory()
      await flushPromises()
      expect(subscriptions.active('onClipboardChanged')).toBe(1)
      expect(vi.getTimerCount()).toBe(1)

      wrapper.unmount()
      mounted.pop()
      expect(subscriptions.active('onClipboardChanged')).toBe(0)
      expect(vi.getTimerCount()).toBe(0)
    }
    expect(subscriptions.counts('onClipboardChanged')).toEqual({ subscribed: 50, unsubscribed: 50 })
  })
})

describe('useClipboardHistory render window', () => {
  it.each([300, 1000, 10000])('renders only the first %i-entry window while keeping all data', async (count) => {
    const entries = makeEntries(count)
    const { result } = await mountWithEntries(entries)

    expect(result.visibleEntries.value).toHaveLength(count)
    expect(result.renderedEntries.value).toHaveLength(CLIPBOARD_RENDER_BATCH)
    expect(result.remainingEntriesCount.value).toBe(count - CLIPBOARD_RENDER_BATCH)
    expect(result.hasMoreEntries.value).toBe(true)
    expect(result.renderedEntries.value.map((entry) => entry.id)).toEqual(
      result.visibleEntries.value.slice(0, CLIPBOARD_RENDER_BATCH).map((entry) => entry.id)
    )
    expect(result.countFor('all')).toBe(count)
    expect(result.countFor('text')).toBe(count)
  })

  it('shows no load-more state at or below the batch size', async () => {
    const { result } = await mountWithEntries(makeEntries(CLIPBOARD_RENDER_BATCH))

    expect(result.renderedEntries.value).toHaveLength(CLIPBOARD_RENDER_BATCH)
    expect(result.remainingEntriesCount.value).toBe(0)
    expect(result.hasMoreEntries.value).toBe(false)
    result.showMoreEntries()
    expect(result.renderedEntries.value).toHaveLength(CLIPBOARD_RENDER_BATCH)
  })

  it('reveals additional batches on demand until every entry is rendered', async () => {
    const { result } = await mountWithEntries(makeEntries(300))

    result.showMoreEntries()
    expect(result.renderedEntries.value).toHaveLength(240)
    expect(result.remainingEntriesCount.value).toBe(60)
    expect(result.hasMoreEntries.value).toBe(true)

    result.showMoreEntries()
    expect(result.renderedEntries.value).toHaveLength(300)
    expect(result.remainingEntriesCount.value).toBe(0)
    expect(result.hasMoreEntries.value).toBe(false)

    result.showMoreEntries()
    expect(result.renderedEntries.value).toHaveLength(300)
  })

  it('resets the render window to the first batch when searching or switching filters', async () => {
    const entries = makeEntries(300, {
      pinned: (index) => index < 200,
      text: (index) => (index % 3 === 0 ? `needle ${index}` : `hay ${index}`)
    })
    const { result } = await mountWithEntries(entries)

    result.showMoreEntries()
    expect(result.renderedEntries.value).toHaveLength(240)

    result.query.value = 'needle'
    await nextTick()
    expect(result.visibleEntries.value).toHaveLength(100)
    expect(result.renderedEntries.value).toHaveLength(100)
    expect(result.remainingEntriesCount.value).toBe(0)
    expect(result.hasMoreEntries.value).toBe(false)

    result.query.value = ''
    await nextTick()
    expect(result.renderedEntries.value).toHaveLength(CLIPBOARD_RENDER_BATCH)
    expect(result.remainingEntriesCount.value).toBe(180)

    result.showMoreEntries()
    expect(result.renderedEntries.value).toHaveLength(240)

    result.filter.value = 'pinned'
    await nextTick()
    expect(result.visibleEntries.value).toHaveLength(200)
    expect(result.renderedEntries.value).toHaveLength(CLIPBOARD_RENDER_BATCH)
    expect(result.remainingEntriesCount.value).toBe(80)

    result.showMoreEntries()
    expect(result.renderedEntries.value).toHaveLength(200)
    expect(result.hasMoreEntries.value).toBe(false)

    result.filter.value = 'all'
    await nextTick()
    expect(result.renderedEntries.value).toHaveLength(CLIPBOARD_RENDER_BATCH)
    expect(result.remainingEntriesCount.value).toBe(180)
  })

  it('select-all covers every filtered entry including hidden ones, and selection survives loading more', async () => {
    const entries = makeEntries(300, { pinned: (index) => index < 200 })
    const { result } = await mountWithEntries(entries)
    const hiddenId = result.visibleEntries.value[250].id

    result.selecting.value = true
    result.toggleSelectAll(true)
    expect(result.selectedIds.value).toHaveLength(300)
    expect(result.selectedIds.value).toContain(hiddenId)
    expect(result.allVisibleSelected.value).toBe(true)
    expect(result.renderedEntries.value).toHaveLength(CLIPBOARD_RENDER_BATCH)

    result.showMoreEntries()
    result.showMoreEntries()
    expect(result.renderedEntries.value).toHaveLength(300)
    expect(result.selectedIds.value).toHaveLength(300)
    expect(result.allVisibleSelected.value).toBe(true)

    result.toggleEntrySelection(hiddenId)
    expect(result.selectedIds.value).toHaveLength(299)
    expect(result.allVisibleSelected.value).toBe(false)
    result.toggleEntrySelection(hiddenId)
    expect(result.allVisibleSelected.value).toBe(true)

    result.toggleSelectAll(false)
    expect(result.selectedIds.value).toHaveLength(0)

    result.filter.value = 'pinned'
    await nextTick()
    expect(result.visibleEntries.value).toHaveLength(200)
    result.toggleSelectAll(true)
    expect(result.selectedIds.value).toHaveLength(200)
    expect(result.selectedIds.value).toContain(result.visibleEntries.value[150].id)
    expect(result.selectedIds.value).not.toContain('entry-250')
    expect(result.allVisibleSelected.value).toBe(true)
  })

  it('keeps the current render window across clipboard state updates and refreshes', async () => {
    let subscriber: ((_state: any) => void) | null = null
    api.onClipboardChanged.mockImplementation((handler: (_state: any) => void) => {
      subscriber = handler
      return vi.fn()
    })
    const { result } = await mountWithEntries(makeEntries(300))

    result.showMoreEntries()
    expect(result.renderedEntries.value).toHaveLength(240)

    subscriber!({ entries: makeEntries(400, { prefix: 'next' }), paused: false })
    await nextTick()
    expect(result.visibleEntries.value).toHaveLength(400)
    expect(result.renderedEntries.value).toHaveLength(240)
    expect(result.remainingEntriesCount.value).toBe(160)
    expect(result.hasMoreEntries.value).toBe(true)

    api.clipboardHistory.mockResolvedValue({ entries: makeEntries(500, { prefix: 'refreshed' }), paused: false })
    await result.refreshHistory()
    expect(result.renderedEntries.value).toHaveLength(240)
    expect(result.remainingEntriesCount.value).toBe(260)

    subscriber!({ entries: makeEntries(100, { prefix: 'small' }), paused: false })
    await nextTick()
    expect(result.renderedEntries.value).toHaveLength(100)
    expect(result.hasMoreEntries.value).toBe(false)

    subscriber!({ entries: makeEntries(300, { prefix: 'again' }), paused: false })
    await nextTick()
    expect(result.renderedEntries.value).toHaveLength(240)
    expect(result.hasMoreEntries.value).toBe(true)
  })

  it('keeps snippet filtering and empty-state copy independent of the render window', async () => {
    const snippets = ref([
      { id: 's-1', name: 'alpha', text: 'first snippet' },
      { id: 's-2', name: 'beta', text: 'second snippet' }
    ])
    const { result } = await mountWithEntries(makeEntries(300, { text: (index) => `alpha ${index}` }), { snippets })

    result.query.value = 'alpha'
    await nextTick()
    expect(result.visibleSnippets.value.map((snippet) => snippet.id)).toEqual(['s-1'])
    expect(result.emptyTitle.value).toBe('没有匹配的记录')
    expect(result.countFor('all')).toBe(300)
    expect(result.renderedEntries.value).toHaveLength(120)
  })
})
