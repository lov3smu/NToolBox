import { vi } from 'vitest'

export interface ListenerSnapshot {
  window: number
  document: number
  total: number
  activeKeys: string[]
}

interface ListenerEntry {
  target: 'window' | 'document'
  type: string
  capture: boolean
  handler: unknown
}

/**
 * 统计 window/document 上仍然活跃的原生事件监听器。
 * 每次挂载/卸载循环结束后与调用前的基线对比，可复现异步注册或拖拽/防抖残留。
 */
export function createListenerTracker() {
  const installed = new Set<'window' | 'document'>()
  const handlers = new WeakMap<object, number>()
  let nextHandlerId = 1
  const active = new Map<string, ListenerEntry>()
  let addCalls = 0
  let removeCalls = 0

  function handlerId(handler: unknown): string {
    if (handler === null) return 'null'
    if (typeof handler === 'function' || typeof handler === 'object') {
      let id = handlers.get(handler as object)
      if (!id) {
        id = nextHandlerId++
        handlers.set(handler as object, id)
      }
      return `h${id}`
    }
    return `v${String(handler)}`
  }

  function captureOf(options: unknown): boolean {
    if (typeof options === 'boolean') return options
    return Boolean((options as { capture?: boolean } | undefined)?.capture)
  }

  function keyOf(target: 'window' | 'document', type: string, handler: unknown, options: unknown) {
    return `${target}:${type}:${captureOf(options) ? 1 : 0}:${handlerId(handler)}`
  }

  function install() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return
    const entries: Array<[label: 'window' | 'document', target: EventTarget]> = [
      ['window', window],
      ['document', document]
    ]
    for (const [label, target] of entries) {
      if (installed.has(label)) continue
      installed.add(label)
      const originalAdd = target.addEventListener.bind(target)
      const originalRemove = target.removeEventListener.bind(target)
      vi.spyOn(target, 'addEventListener').mockImplementation((type: string, handler: any, options?: any) => {
        addCalls += 1
        if (handler) {
          active.set(keyOf(label, type, handler, options), {
            target: label,
            type,
            capture: captureOf(options),
            handler
          })
        }
        return originalAdd(type, handler, options)
      })
      vi.spyOn(target, 'removeEventListener').mockImplementation((type: string, handler: any, options?: any) => {
        removeCalls += 1
        if (handler) active.delete(keyOf(label, type, handler, options))
        return originalRemove(type, handler, options)
      })
    }
  }

  function restore() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return
    if (installed.has('window')) vi.mocked(window.addEventListener).mockRestore()
    if (installed.has('window')) vi.mocked(window.removeEventListener).mockRestore()
    if (installed.has('document')) vi.mocked(document.addEventListener).mockRestore()
    if (installed.has('document')) vi.mocked(document.removeEventListener).mockRestore()
    installed.clear()
  }

  function snapshot(): ListenerSnapshot {
    let windowCount = 0
    let documentCount = 0
    for (const entry of active.values()) {
      if (entry.target === 'window') windowCount += 1
      else documentCount += 1
    }
    return {
      window: windowCount,
      document: documentCount,
      total: active.size,
      activeKeys: [...active.keys()].sort()
    }
  }

  return {
    install,
    restore,
    snapshot,
    counts: () => ({ addCalls, removeCalls }),
    clear: () => active.clear()
  }
}

export interface IpcSubscriptionCounts {
  subscribed: number
  unsubscribed: number
}

/**
 * 模拟 preload 暴露的 on* 订阅：每次订阅计数并返回可统计的取消函数。
 * 与 createListenerTracker 一起用于断言 IPC listener 注册/取消回到基线。
 */
export function createIpcSubscriptionTracker() {
  const entries = new Map<string, IpcSubscriptionCounts>()

  function ensure(name: string): IpcSubscriptionCounts {
    let entry = entries.get(name)
    if (!entry) {
      entry = { subscribed: 0, unsubscribed: 0 }
      entries.set(name, entry)
    }
    return entry
  }

  function handler(name: string) {
    return (callback?: unknown) => {
      void callback
      const entry = ensure(name)
      entry.subscribed += 1
      return vi.fn(() => {
        entry.unsubscribed += 1
      })
    }
  }

  function active(name: string): number {
    const entry = entries.get(name)
    return entry ? entry.subscribed - entry.unsubscribed : 0
  }

  function totalActive(): number {
    let total = 0
    for (const name of entries.keys()) total += active(name)
    return total
  }

  function counts(name: string): IpcSubscriptionCounts {
    return { ...ensure(name) }
  }

  function reset() {
    entries.clear()
  }

  return { handler, active, totalActive, counts, reset }
}

export interface Deferred<T> {
  promise: Promise<T>
  resolve: (_value: T | PromiseLike<T>) => void
  reject: (_reason?: unknown) => void
}

export function createDeferred<T = unknown>(): Deferred<T> {
  let resolve!: (_value: T | PromiseLike<T>) => void
  let reject!: (_reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}
