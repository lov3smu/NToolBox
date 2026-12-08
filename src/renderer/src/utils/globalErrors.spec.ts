// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createGlobalErrorReporter,
  errorMessage,
  fatalError,
  installGlobalErrorHandlers,
  isChunkLoadError
} from '@/utils/globalErrors'

afterEach(() => {
  fatalError.value = null
  vi.restoreAllMocks()
})

describe('global error helpers', () => {
  it('recognizes chunk load failures', () => {
    expect(isChunkLoadError(new Error('Failed to fetch dynamically imported module: /assets/Chat.js'))).toBe(true)
    expect(isChunkLoadError(new Error('Importing a module script failed.'))).toBe(true)
    expect(isChunkLoadError({ message: 'ChunkLoadError: Loading chunk 3 failed' })).toBe(true)
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false)
    expect(isChunkLoadError('plain failure')).toBe(false)
  })

  it('normalizes unknown error shapes into messages', () => {
    expect(errorMessage(new Error('boom'))).toBe('boom')
    expect(errorMessage('boom')).toBe('boom')
    expect(errorMessage({ code: 1 })).toBe('{"code":1}')
    expect(errorMessage(null)).toBe('Unknown error')
    expect(errorMessage(undefined)).toBe('Unknown error')
    expect(errorMessage(0)).toBe('0')
  })

  it('notifies once for duplicated messages inside the dedupe window', () => {
    const notify = vi.fn()
    let clock = 1000
    const reporter = createGlobalErrorReporter({ notify, now: () => clock })
    vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(reporter.report(new Error('same failure'), 'window')).toBe(true)
    expect(reporter.report(new Error('same failure'), 'unhandledrejection')).toBe(false)
    clock += 3100
    expect(reporter.report(new Error('same failure'), 'window')).toBe(true)
    expect(notify).toHaveBeenCalledTimes(2)
    expect(notify).toHaveBeenCalledWith('same failure')
  })

  it('shows the fatal state instead of a toast for chunk failures', () => {
    const notify = vi.fn()
    const reporter = createGlobalErrorReporter({ notify })
    vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(reporter.report(new Error('Failed to fetch dynamically imported module: /assets/x.js'), 'router')).toBe(true)
    expect(notify).not.toHaveBeenCalled()
    expect(fatalError.value?.message).toContain('dynamically imported module')

    reporter.reset()
    expect(fatalError.value).toBeNull()
  })

  it('wires window, vue and router handlers and detaches window listeners', () => {
    const notify = vi.fn()
    const reporter = createGlobalErrorReporter({ notify })
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const app = { config: {} } as any
    let routerHandler = null
    const router = { onError: (callback) => (routerHandler = callback) } as any
    const dispose = installGlobalErrorHandlers({ app, router, reporter })

    expect(typeof app.config.errorHandler).toBe('function')
    app.config.errorHandler(new Error('vue failed'), null, 'render')
    expect(notify).toHaveBeenCalledWith('vue failed')

    const windowError = Object.assign(new Event('error'), { message: 'window failed' })
    window.dispatchEvent(windowError)
    expect(notify).toHaveBeenCalledWith('window failed')

    const rejection = Object.assign(new Event('unhandledrejection'), { reason: new Error('promise failed') })
    window.dispatchEvent(rejection)
    expect(notify).toHaveBeenCalledWith('promise failed')

    routerHandler(new Error('router failed'))
    expect(notify).toHaveBeenCalledWith('router failed')

    dispose()
    window.dispatchEvent(new Event('error'))
    expect(notify).toHaveBeenCalledTimes(4)
  })
})
