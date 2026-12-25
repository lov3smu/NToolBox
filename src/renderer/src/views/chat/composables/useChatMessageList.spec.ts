// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { useChatMessageList } from './useChatMessageList'

vi.mock('@/utils/clipboard', () => ({ copyToClipboard: vi.fn(async () => true) }))
vi.mock('@/i18n', () => ({ t: (key: string) => key }))

const mounted: any[] = []
let originalRaf: any
let originalCancel: any

function mountMessageList() {
  let result: ReturnType<typeof useChatMessageList>
  const wrapper = mount(
    defineComponent({
      setup() {
        result = useChatMessageList({
          getCurrentSession: () => null,
          getSessions: () => [],
          workspaceLabel: (value: string) => value,
          scheduleScrollSave: vi.fn(),
          showSuccess: vi.fn(),
          showError: vi.fn()
        })
        return () => h('div')
      }
    })
  )
  const entry = {
    result: result!,
    wrapper,
    unmount: () => {
      wrapper.unmount()
      const index = mounted.indexOf(entry)
      if (index >= 0) mounted.splice(index, 1)
    }
  }
  mounted.push(entry)
  return entry
}

let raf: ReturnType<typeof vi.fn>
let cancel: ReturnType<typeof vi.fn>
const pendingFrames = new Map<number, FrameRequestCallback>()
let nextFrameId = 101

beforeEach(() => {
  originalRaf = window.requestAnimationFrame
  originalCancel = window.cancelAnimationFrame
  pendingFrames.clear()
  nextFrameId = 101
  raf = vi.fn((callback: FrameRequestCallback) => {
    const id = nextFrameId
    nextFrameId += 1
    pendingFrames.set(id, callback)
    return id
  })
  cancel = vi.fn((id: number) => {
    pendingFrames.delete(id)
  })
  window.requestAnimationFrame = raf as any
  window.cancelAnimationFrame = cancel as any
})

afterEach(() => {
  for (const entry of [...mounted]) entry.unmount()
  pendingFrames.clear()
  window.requestAnimationFrame = originalRaf
  window.cancelAnimationFrame = originalCancel
})

function runFrame(id?: number) {
  const frameId = id ?? [...pendingFrames.keys()][0]
  const callback = pendingFrames.get(frameId)
  pendingFrames.delete(frameId)
  callback?.(0)
}

function createContainer({ scrollHeight = 1200, clientHeight = 400, scrollTop = 800 } = {}) {
  return {
    scrollHeight,
    clientHeight,
    scrollTop,
    scrollTo: vi.fn(),
    querySelector: vi.fn(() => null),
    getBoundingClientRect: () => ({ top: 100 })
  }
}

function attachContainer(entry: { result: ReturnType<typeof useChatMessageList> }, container: any) {
  const revealMessage = vi.fn()
  ;(entry.result as any).messageListRef.value = { messagesContainer: container, revealMessage }
  return revealMessage
}

describe('useChatMessageList lifecycle', () => {
  it('cancels a pending scroll animation frame on unmount', () => {
    const entry = mountMessageList()
    entry.result.scrollToBottom()
    expect(raf).toHaveBeenCalledTimes(1)

    entry.unmount()
    expect(cancel).toHaveBeenCalledWith(101)
  })

  it('cancels pending frames across 50 mount/unmount cycles', () => {
    let frame = 0
    raf.mockImplementation(() => {
      frame += 1
      return frame
    })

    for (let cycle = 0; cycle < 50; cycle += 1) {
      const entry = mountMessageList()
      entry.result.scrollToBottom()
      entry.unmount()
      expect(cancel).toHaveBeenLastCalledWith(cycle + 1)
    }
    expect(cancel).toHaveBeenCalledTimes(50)
  })
})

describe('useChatMessageList scrolling', () => {
  it('follows bottom only while sticky and skips after the user scrolls away', () => {
    const entry = mountMessageList()
    const container = createContainer({ scrollHeight: 1200, clientHeight: 400, scrollTop: 800 })
    attachContainer(entry, container)
    expect(entry.result.atBottom.value).toBe(true)

    entry.result.followBottom()
    expect(raf).toHaveBeenCalledTimes(1)
    runFrame()
    expect(container.scrollTop).toBe(1200)
    expect(entry.result.atBottom.value).toBe(true)

    container.scrollTop = 300
    entry.result.handleMessagesScroll()
    expect(entry.result.atBottom.value).toBe(false)
    entry.result.followBottom()
    expect(raf).toHaveBeenCalledTimes(1)
  })

  it('cancels a queued follow frame when the user scrolls up before it runs', () => {
    const entry = mountMessageList()
    const container = createContainer({ scrollHeight: 1200, clientHeight: 400, scrollTop: 800 })
    attachContainer(entry, container)
    entry.result.followBottom()
    const frameId = [...pendingFrames.keys()][0]
    expect(raf).toHaveBeenCalledTimes(1)

    container.scrollTop = 200
    entry.result.handleMessagesScroll()

    expect(cancel).toHaveBeenCalledWith(frameId)
    expect(pendingFrames.size).toBe(0)
    expect(container.scrollTop).toBe(200)
    expect(entry.result.atBottom.value).toBe(false)
  })

  it('forces bottom for send and scroll-latest even when scrolled up or a follow frame is pending', () => {
    const entry = mountMessageList()
    const container = createContainer({ scrollHeight: 1200, clientHeight: 400, scrollTop: 800 })
    attachContainer(entry, container)

    entry.result.followBottom()
    const frameId = [...pendingFrames.keys()][0]
    entry.result.atBottom.value = false
    entry.result.scrollToBottom()
    expect(pendingFrames.size).toBe(1)
    runFrame(frameId)
    expect(container.scrollTop).toBe(1200)
    expect(entry.result.atBottom.value).toBe(true)

    container.scrollTop = 100
    entry.result.handleMessagesScroll()
    entry.result.scrollToLatest()
    expect(raf).toHaveBeenCalledTimes(2)
    runFrame()
    expect(container.scrollTop).toBe(1200)
    expect(entry.result.atBottom.value).toBe(true)
  })

  it('cancels pending follow and marks away from bottom when jumping to an earlier question', async () => {
    const entry = mountMessageList()
    const container = createContainer({ scrollHeight: 2000, clientHeight: 400, scrollTop: 500 })
    const target = { getBoundingClientRect: vi.fn(() => ({ top: 300 })) }
    container.querySelector.mockReturnValue(target)
    const revealMessage = attachContainer(entry, container)

    entry.result.followBottom()
    const frameId = [...pendingFrames.keys()][0]
    await entry.result.jumpToQuestion(3)

    expect(cancel).toHaveBeenCalledWith(frameId)
    expect(pendingFrames.size).toBe(0)
    expect(revealMessage).toHaveBeenCalledWith(3)
    expect(container.querySelector).toHaveBeenCalledWith('[data-message-index="3"]')
    expect(container.scrollTo).toHaveBeenCalledWith({ top: 692, behavior: 'smooth' })
    expect(entry.result.atBottom.value).toBe(false)
  })
})
