// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAutoSaveConfig } from './useAutoSaveConfig'

const ipc = vi.hoisted(() => ({
  configLastError: vi.fn(async () => ''),
  getLastIpcError: vi.fn(() => '')
}))

vi.mock('@/ipc', () => ipc)
vi.mock('@/i18n', () => ({
  t: (key: string, params?: { error?: string }) => (params?.error ? `${key}: ${params.error}` : key)
}))

async function flushMicrotasks(times = 6) {
  for (let index = 0; index < times; index += 1) await Promise.resolve()
}

function deferred<T>() {
  let resolve!: (_value: T | PromiseLike<T>) => void
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

function createHarness(
  initial: { kind?: string; payload?: any; error?: string; delay?: number; beforeFlush?: () => Promise<unknown> } = {}
) {
  let kind = initial.kind ?? 'general'
  let payload: any = initial.payload ?? { value: 1 }
  let error = initial.error ?? ''
  const save = vi.fn(async () => true)
  const onSaved = vi.fn(async () => {})
  const showError = vi.fn()
  const autoSave = useAutoSaveConfig({
    getKind: () => kind,
    buildPayload: () => payload,
    getError: () => error,
    save,
    onSaved,
    showError,
    beforeFlush: initial.beforeFlush,
    delay: initial.delay ?? 400
  })
  return {
    autoSave,
    save,
    onSaved,
    showError,
    setKind: (value: string) => {
      kind = value
    },
    setPayload: (value: any) => {
      payload = value
    },
    setError: (value: string) => {
      error = value
    }
  }
}

describe('useAutoSaveConfig', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    ipc.configLastError.mockResolvedValue('')
    ipc.getLastIpcError.mockReturnValue('')
    document.body.innerHTML = ''
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('does not persist before ready and seeds saved snapshots per kind', async () => {
    const harness = createHarness()
    harness.autoSave.schedule()
    await vi.advanceTimersByTimeAsync(400)
    await flushMicrotasks()

    expect(harness.autoSave.isReady()).toBe(false)
    await expect(harness.autoSave.flush(false, 'general')).resolves.toBe(true)
    expect(harness.save).not.toHaveBeenCalled()

    harness.autoSave.markReady()
    harness.autoSave.seedSavedStates(['general'])

    expect(harness.autoSave.isReady()).toBe(true)
    await expect(harness.autoSave.flush(false, 'general')).resolves.toBe(true)
    expect(harness.save).not.toHaveBeenCalled()

    harness.setPayload({ value: 2 })
    await expect(harness.autoSave.flush(false, 'model')).resolves.toBe(true)
    expect(harness.save).toHaveBeenCalledWith({ value: 2 }, 'model')
    expect(harness.onSaved).toHaveBeenCalledWith('model', { value: 2 })
  })

  it('debounces schedule, flushes the latest payload and deduplicates repeat flushes', async () => {
    const harness = createHarness()
    harness.autoSave.markReady()

    harness.setPayload({ value: 1 })
    harness.autoSave.schedule()
    await vi.advanceTimersByTimeAsync(200)
    harness.setPayload({ value: 2 })
    harness.autoSave.schedule()
    await vi.advanceTimersByTimeAsync(399)
    expect(harness.save).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    await flushMicrotasks()
    expect(harness.save).toHaveBeenCalledTimes(1)
    expect(harness.save).toHaveBeenCalledWith({ value: 2 }, 'general')
    expect(harness.onSaved).toHaveBeenCalledWith('general', { value: 2 })

    await expect(harness.autoSave.flush(false, 'general')).resolves.toBe(true)
    expect(harness.save).toHaveBeenCalledTimes(1)
  })

  it('skips the timer flush without rescheduling while a text input has focus', async () => {
    const harness = createHarness()
    harness.autoSave.markReady()
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()
    expect(document.activeElement).toBe(input)

    harness.autoSave.schedule()
    await vi.advanceTimersByTimeAsync(400)
    await vi.advanceTimersByTimeAsync(1000)
    await flushMicrotasks()

    expect(harness.save).not.toHaveBeenCalled()

    await expect(harness.autoSave.flush(true)).resolves.toBe(true)
    expect(harness.save).toHaveBeenCalledTimes(1)
  })

  it('only reports validation errors when force is true and blocks the save', async () => {
    const harness = createHarness({ error: 'invalid value' })
    harness.autoSave.markReady()

    await expect(harness.autoSave.flush(false)).resolves.toBe(false)
    expect(harness.save).not.toHaveBeenCalled()
    expect(harness.showError).not.toHaveBeenCalled()

    await expect(harness.autoSave.flush(true)).resolves.toBe(false)
    expect(harness.save).not.toHaveBeenCalled()
    expect(harness.showError).toHaveBeenCalledWith('invalid value')
  })

  it('skips focusout flushes inside provider cards and forces them elsewhere', async () => {
    const harness = createHarness({ error: 'invalid value' })
    harness.autoSave.markReady()
    const providerTarget = {
      closest: (selector: string) => (selector === '.provider-card' ? {} : null)
    }
    const outsideTarget = {
      closest: () => null
    }

    harness.autoSave.onFocusOut({ target: providerTarget })
    await flushMicrotasks()
    expect(harness.showError).not.toHaveBeenCalled()

    harness.autoSave.onFocusOut({ target: outsideTarget })
    await flushMicrotasks()
    expect(harness.showError).toHaveBeenCalledWith('invalid value')
  })

  it('serializes queued flushes and builds each payload when its task runs', async () => {
    const harness = createHarness()
    harness.autoSave.markReady()
    const firstSave = deferred<boolean>()
    const secondSave = deferred<boolean>()
    harness.save.mockImplementationOnce(() => firstSave.promise).mockImplementationOnce(() => secondSave.promise)

    harness.setPayload({ value: 1 })
    const firstFlush = harness.autoSave.flush(false, 'general')
    await flushMicrotasks()
    expect(harness.save).toHaveBeenCalledTimes(1)
    expect(harness.save).toHaveBeenNthCalledWith(1, { value: 1 }, 'general')

    harness.setPayload({ value: 2 })
    const secondFlush = harness.autoSave.flush(false, 'general')
    await flushMicrotasks()
    expect(harness.save).toHaveBeenCalledTimes(1)

    firstSave.resolve(true)
    await flushMicrotasks()
    expect(harness.save).toHaveBeenCalledTimes(2)
    expect(harness.save).toHaveBeenNthCalledWith(2, { value: 2 }, 'general')

    secondSave.resolve(true)
    await expect(firstFlush).resolves.toBe(true)
    await expect(secondFlush).resolves.toBe(true)
  })

  it('does not overwrite a baseline advanced while a save is in flight', async () => {
    const harness = createHarness()
    harness.autoSave.markReady()
    harness.autoSave.seedSavedStates(['general'])
    const pendingSave = deferred<boolean>()
    harness.save.mockImplementationOnce(() => pendingSave.promise)
    harness.setPayload({ value: 2 })

    const pending = harness.autoSave.flush(false, 'general')
    await flushMicrotasks()
    expect(harness.save).toHaveBeenCalledWith({ value: 2 }, 'general')

    harness.autoSave.setSavedState('general', { value: 9 })
    pendingSave.resolve(true)
    await pending

    expect(harness.autoSave.getSavedState('general')).toBe(JSON.stringify({ value: 9 }))
  })

  it('only reports save failures when force is true', async () => {
    const harness = createHarness()
    harness.autoSave.markReady()
    harness.save.mockResolvedValueOnce(false)

    await expect(harness.autoSave.flush(false)).resolves.toBe(false)
    expect(harness.showError).not.toHaveBeenCalled()

    harness.save.mockResolvedValueOnce(false)
    ipc.configLastError.mockResolvedValueOnce('disk full')
    await expect(harness.autoSave.flush(true)).resolves.toBe(false)
    expect(harness.showError).toHaveBeenCalledTimes(1)
    expect(harness.showError.mock.calls[0][0]).toContain('disk full')
  })

  it('exposes saved baselines so external merges can advance them', async () => {
    const harness = createHarness()
    harness.autoSave.markReady()
    harness.autoSave.seedSavedStates(['general'])

    expect(harness.autoSave.getSavedState('general')).toBe(JSON.stringify({ value: 1 }))
    harness.setPayload({ value: 2 })
    harness.autoSave.setSavedState('general', { value: 2 })
    expect(harness.autoSave.getSavedState('general')).toBe(JSON.stringify({ value: 2 }))

    await expect(harness.autoSave.flush(false, 'general')).resolves.toBe(true)
    expect(harness.save).not.toHaveBeenCalled()
  })

  it('awaits beforeFlush before building and saving the payload', async () => {
    const gate = deferred<boolean>()
    const beforeFlush = vi.fn(() => gate.promise)
    const harness = createHarness({ beforeFlush })
    harness.autoSave.markReady()
    harness.setPayload({ value: 2 })

    const pending = harness.autoSave.flush(false, 'general')
    await flushMicrotasks()
    expect(beforeFlush).toHaveBeenCalledWith('general')
    expect(harness.save).not.toHaveBeenCalled()

    harness.setPayload({ value: 3 })
    gate.resolve(true)
    await pending

    expect(harness.save).toHaveBeenCalledWith({ value: 3 }, 'general')
  })
})
