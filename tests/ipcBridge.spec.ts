import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { IPC_LISTENERS, IPC_METHODS } from '../src/shared/ipc'

const electron = vi.hoisted(() => ({
  exposeInMainWorld: vi.fn(),
  invoke: vi.fn(),
  on: vi.fn(),
  removeListener: vi.fn(),
  getPathForFile: vi.fn()
}))

vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: electron.exposeInMainWorld },
  ipcRenderer: {
    invoke: electron.invoke,
    on: electron.on,
    removeListener: electron.removeListener
  },
  webUtils: { getPathForFile: electron.getPathForFile }
}))

describe('IPC preload bridge', () => {
  let api: Record<string, any> = {}

  beforeAll(async () => {
    await import('../src/preload/index')
    const exposed = electron.exposeInMainWorld.mock.calls.find(([name]) => name === 'electronAPI')
    if (!exposed) throw new Error('preload did not expose electronAPI')
    api = exposed[1]
  })

  it('exposes every contract method and listener', () => {
    const expected = new Set([
      ...IPC_METHODS.map((method) => method.name),
      ...IPC_LISTENERS.map((listener) => listener.name),
      'platform',
      'getPathForFile'
    ])
    expect(new Set(Object.keys(api))).toEqual(expected)
    expect(Object.keys(api)).toHaveLength(expected.size)
    for (const method of IPC_METHODS) expect(api[method.name], method.name).toBeTypeOf('function')
    for (const listener of IPC_LISTENERS) expect(api[listener.name], listener.name).toBeTypeOf('function')
  })

  it('forwards every method to its contract channel', async () => {
    electron.invoke.mockResolvedValue({ __ipc: true, ok: true, data: 'result' })
    for (const method of IPC_METHODS) {
      electron.invoke.mockClear()
      await expect(api[method.name](1, 'two')).resolves.toBe('result')
      expect(electron.invoke).toHaveBeenCalledWith(method.channel, 1, 'two')
    }
  })

  it('subscribes every listener to its contract channel and returns unsubscribe', () => {
    for (const listener of IPC_LISTENERS) {
      electron.on.mockClear()
      electron.removeListener.mockClear()
      const callback = vi.fn()
      const unsubscribe = api[listener.name](callback)
      expect(electron.on).toHaveBeenCalledWith(listener.channel, expect.any(Function))
      const onCall = electron.on.mock.calls.at(-1)
      if (!onCall) throw new Error(`listener not registered: ${listener.name}`)
      const [channel, handler] = onCall
      handler({}, { listener: listener.name })
      expect(callback).toHaveBeenCalledWith({ listener: listener.name })
      unsubscribe()
      expect(electron.removeListener).toHaveBeenCalledWith(channel, handler)
    }
  })
})

describe('IPC renderer bridge', () => {
  let facade: Record<string, any> = {}

  beforeAll(async () => {
    vi.stubGlobal('window', { electronAPI: {} })
    facade = await import('../src/renderer/src/ipc/index')
  })

  afterAll(() => {
    vi.unstubAllGlobals()
  })

  it('exports every contract method and listener', () => {
    const staticExports = new Set(['default', 'platform', 'getPathForFile', 'getLastIpcError'])
    const exported = Object.keys(facade)
      .filter((name) => !staticExports.has(name))
      .sort()
    const expected = [
      ...IPC_METHODS.map((method) => method.name),
      ...IPC_LISTENERS.map((listener) => listener.name)
    ].sort()
    expect(exported).toEqual(expected)
  })
})
