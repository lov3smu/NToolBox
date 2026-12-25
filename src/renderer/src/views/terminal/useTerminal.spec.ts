// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { useTerminal } from './useTerminal'
import {
  createDeferred,
  createIpcSubscriptionTracker,
  createListenerTracker
} from '../../../../../tests/helpers/lifecycleTracker'

const xtermState = vi.hoisted(() => ({
  instances: [] as any[]
}))

vi.mock('@xterm/xterm', () => ({
  Terminal: class {
    cols = 80
    rows = 24
    options: Record<string, any> = {}
    unicode = { activeVersion: '' }
    constructor() {
      xtermState.instances.push(this)
    }
    open = vi.fn()
    loadAddon = vi.fn()
    onData = vi.fn()
    onTitleChange = vi.fn()
    onSelectionChange = vi.fn()
    attachCustomKeyEventHandler = vi.fn()
    write = vi.fn()
    focus = vi.fn()
    dispose = vi.fn()
    reset = vi.fn()
    clear = vi.fn()
    paste = vi.fn()
    hasSelection = () => false
    getSelection = () => ''
  }
}))

vi.mock('@xterm/addon-fit', () => ({
  FitAddon: class {
    fit = vi.fn()
  }
}))

vi.mock('@xterm/addon-unicode11', () => ({
  Unicode11Addon: class {}
}))

vi.mock('@xterm/addon-web-links', () => ({
  WebLinksAddon: class {
    constructor(_handler?: unknown) {}
  }
}))

const api = vi.hoisted(() => ({
  clipboardReadText: vi.fn(),
  copyToClipboard: vi.fn(),
  getConfig: vi.fn(),
  getLastIpcError: vi.fn(),
  onTerminalData: vi.fn(),
  onTerminalExit: vi.fn(),
  openExternal: vi.fn(),
  patchConfig: vi.fn(),
  terminalCreate: vi.fn(),
  terminalKill: vi.fn(),
  terminalListShells: vi.fn(),
  terminalResize: vi.fn(),
  terminalWrite: vi.fn()
}))

vi.mock('@/ipc', () => api)

const resizeObservers: Array<{ disconnected: boolean; observe: ReturnType<typeof vi.fn> }> = []

class FakeResizeObserver {
  disconnected = false
  observe = vi.fn()
  disconnect = vi.fn(() => {
    this.disconnected = true
  })
  constructor(_callback?: unknown) {
    resizeObservers.push(this as any)
  }
}

const mounted: Array<{ wrapper: any; result: ReturnType<typeof useTerminal>; unmount: () => void }> = []

function mountTerminal() {
  let result: ReturnType<typeof useTerminal>
  const wrapper = mount(
    defineComponent({
      setup() {
        result = useTerminal()
        return () => h('div')
      }
    })
  )
  const entry = {
    wrapper,
    result: result!,
    unmount: () => {
      wrapper.unmount()
      const index = mounted.indexOf(entry)
      if (index >= 0) mounted.splice(index, 1)
    }
  }
  mounted.push(entry)
  return entry
}

async function waitForTerminalCreate() {
  await vi.waitFor(() => expect(api.terminalCreate).toHaveBeenCalled())
}

describe('useTerminal lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    xtermState.instances.length = 0
    resizeObservers.length = 0
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    api.getConfig.mockResolvedValue({ terminal: {} })
    api.terminalListShells.mockResolvedValue({ success: true, shells: [], defaultShell: '' })
    api.terminalCreate.mockResolvedValue({ success: true, id: 'pty-default', shell: '/bin/sh', label: 'sh' })
    api.terminalKill.mockResolvedValue(true)
    api.terminalWrite.mockResolvedValue(true)
    api.terminalResize.mockResolvedValue(true)
    api.onTerminalData.mockReturnValue(vi.fn())
    api.onTerminalExit.mockReturnValue(vi.fn())
    api.patchConfig.mockResolvedValue(true)
  })

  afterEach(() => {
    for (const entry of [...mounted]) entry.unmount()
    vi.unstubAllGlobals()
  })

  it('creates no PTY session when unmounted while initial config and shell list are pending', async () => {
    const config = createDeferred<any>()
    const shells = createDeferred<any>()
    api.getConfig.mockReturnValue(config.promise)
    api.terminalListShells.mockReturnValue(shells.promise)
    const listeners = createListenerTracker()
    listeners.install()
    const baseline = listeners.snapshot()

    const { result, unmount } = mountTerminal()
    await flushPromises()
    unmount()
    config.resolve({ terminal: {} })
    shells.resolve({ success: true, shells: [], defaultShell: '' })
    await flushPromises()
    await nextTick()
    await flushPromises()

    expect(api.terminalCreate).not.toHaveBeenCalled()
    expect(api.terminalKill).not.toHaveBeenCalled()
    expect(result.tabs.value).toHaveLength(0)
    expect(listeners.snapshot()).toEqual(baseline)
    listeners.restore()
  })

  it('kills a session whose terminalCreate resolves after unmount', async () => {
    const create = createDeferred<any>()
    api.terminalCreate.mockReturnValue(create.promise)
    const listeners = createListenerTracker()
    listeners.install()
    const baseline = listeners.snapshot()

    const { unmount } = mountTerminal()
    await waitForTerminalCreate()
    unmount()
    create.resolve({ success: true, id: 'pty-unmounted', shell: '/bin/sh', label: 'sh' })
    await flushPromises()

    expect(api.terminalKill).toHaveBeenCalledWith('pty-unmounted')
    expect(listeners.snapshot()).toEqual(baseline)
    listeners.restore()
  })

  it('kills a session when its connecting tab is closed before terminalCreate resolves', async () => {
    const create = createDeferred<any>()
    api.terminalCreate.mockReturnValue(create.promise)

    const { result, unmount } = mountTerminal()
    await waitForTerminalCreate()
    const tabId = result.tabs.value[0].id
    result.closeTab(tabId)
    expect(result.tabs.value).toHaveLength(0)
    expect(api.terminalKill).not.toHaveBeenCalled()

    create.resolve({ success: true, id: 'pty-closed-tab', shell: '/bin/sh', label: 'sh' })
    await flushPromises()

    expect(api.terminalKill).toHaveBeenCalledTimes(1)
    expect(api.terminalKill).toHaveBeenCalledWith('pty-closed-tab')
    unmount()
  })

  it('returns listeners, IPC subscriptions, timers and observers to baseline across 50 cycles', async () => {
    let seq = 0
    api.terminalCreate.mockImplementation(async () => {
      seq += 1
      return { success: true, id: `pty-${seq}`, shell: '/bin/sh', label: 'sh' }
    })
    const subscriptions = createIpcSubscriptionTracker()
    api.onTerminalData.mockImplementation(subscriptions.handler('onTerminalData'))
    api.onTerminalExit.mockImplementation(subscriptions.handler('onTerminalExit'))
    const listeners = createListenerTracker()
    listeners.install()
    const baseline = listeners.snapshot()
    const mutationDisconnect = vi.spyOn(MutationObserver.prototype, 'disconnect')

    for (let cycle = 0; cycle < 50; cycle += 1) {
      const entry = mountTerminal()
      await vi.waitFor(() => expect(entry.result.tabs.value[0]?.sessionId).toBeTruthy())
      const tab = entry.result.tabs.value[0]
      const container = document.createElement('div')
      document.body.appendChild(container)
      entry.result.attachContainer(tab.id, container)
      expect(resizeObservers.filter((observer) => !observer.disconnected)).toHaveLength(1)

      entry.unmount()
      container.remove()
      expect(api.terminalKill).toHaveBeenCalledWith(tab.sessionId)
      expect(resizeObservers.every((observer) => observer.disconnected)).toBe(true)
      expect(listeners.snapshot()).toEqual(baseline)
      expect(subscriptions.active('onTerminalData')).toBe(0)
      expect(subscriptions.active('onTerminalExit')).toBe(0)
    }

    expect(subscriptions.counts('onTerminalData')).toEqual({ subscribed: 50, unsubscribed: 50 })
    expect(subscriptions.counts('onTerminalExit')).toEqual({ subscribed: 50, unsubscribed: 50 })
    expect(mutationDisconnect).toHaveBeenCalledTimes(50)
    expect(xtermState.instances.every((instance) => instance.dispose.mock.calls.length === 1)).toBe(true)
    mutationDisconnect.mockRestore()
    listeners.restore()
  })
})
