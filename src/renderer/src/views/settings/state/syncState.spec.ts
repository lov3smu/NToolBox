import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSyncState } from './syncState'

const ipc = vi.hoisted(() => ({
  managedProfileApply: vi.fn(),
  managedProfileClear: vi.fn(),
  managedProfileFetch: vi.fn(),
  managedProfileGet: vi.fn(),
  managedProfilePick: vi.fn(),
  managedProfileRefresh: vi.fn(),
  reloadConfig: vi.fn(),
  syncClear: vi.fn(),
  syncGetStatus: vi.fn(),
  syncNow: vi.fn(),
  syncPickDirectory: vi.fn(),
  syncPreview: vi.fn(),
  syncSetAutoSync: vi.fn(),
  syncSetDeviceName: vi.fn(),
  syncSetPassphrase: vi.fn(),
  syncSetSections: vi.fn()
}))

vi.mock('@/ipc', () => ipc)
vi.mock('@/i18n', () => ({ t: (key: string) => key }))

function deferred<T>() {
  let resolve!: (_value: T | PromiseLike<T>) => void
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

function createHarness() {
  const flush = vi.fn(async () => true)
  const showError = vi.fn()
  const showSuccess = vi.fn()
  const state = createSyncState({ flush, showError, showSuccess })
  return { state, flush, showError, showSuccess }
}

describe('createSyncState persistence waits', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    ipc.reloadConfig.mockResolvedValue(undefined)
    ipc.syncGetStatus.mockResolvedValue({ configured: true })
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it('flushes before sync preview and opens the confirmation with its result', async () => {
    const { state, flush, showError } = createHarness()
    state.syncInfo.value = { ...state.syncInfo.value, configured: true }
    const waiting = deferred<boolean>()
    flush.mockReturnValueOnce(waiting.promise)
    const order: string[] = []
    ipc.syncPreview.mockImplementation(async () => {
      order.push('preview')
      return {
        success: true,
        applied: ['ai'],
        pushed: [],
        conflicts: [],
        remoteDevice: 'remote-device',
        remoteUpdatedAt: '2026-12-18T00:00:00.000Z'
      }
    })

    const pending = state.runSyncNow()
    expect(flush).toHaveBeenCalledWith(true)
    expect(order).toEqual([])

    waiting.resolve(true)
    await pending

    expect(order).toEqual(['preview'])
    expect(showError).not.toHaveBeenCalled()
    expect(state.syncBusy.value).toBe(false)
    expect(state.syncConfirm.value).toMatchObject({
      visible: true,
      applied: ['ai'],
      remoteDevice: 'remote-device',
      remoteUpdatedAt: '2026-12-18T00:00:00.000Z'
    })
  })

  it('confirms sync without re-flushing, reloads applied sections, and schedules a page reload', async () => {
    const { state, flush, showSuccess } = createHarness()
    const order: string[] = []
    ipc.syncNow.mockImplementation(async () => {
      order.push('syncNow')
      return { success: true, applied: ['ai'], pushed: [], conflicts: [] }
    })
    ipc.syncGetStatus.mockImplementation(async () => {
      order.push('status')
      return { configured: true }
    })
    ipc.reloadConfig.mockImplementation(async () => {
      order.push('reload')
    })

    await state.confirmSyncNow()

    expect(flush).not.toHaveBeenCalled()
    expect(ipc.syncNow).toHaveBeenCalledWith(undefined)
    expect(order).toEqual(['syncNow', 'status', 'reload'])
    expect(state.syncBusy.value).toBe(false)
    expect(showSuccess).toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(1)
  })

  it('flushes before applying the managed profile, reloads, and schedules a page reload', async () => {
    const { state, flush, showError, showSuccess } = createHarness()
    state.managedProfileConfirm.value = {
      visible: true,
      mode: 'apply',
      raw: 'raw-profile',
      source: { kind: 'file', value: '/tmp/profile.json' },
      profile: { name: 'Team', paths: [] }
    }
    const waiting = deferred<boolean>()
    flush.mockReturnValueOnce(waiting.promise)
    const order: string[] = []
    ipc.managedProfileApply.mockImplementation(async () => {
      order.push('apply')
      return { success: true }
    })
    ipc.reloadConfig.mockImplementation(async () => {
      order.push('reload')
    })

    const pending = state.confirmManagedProfileAction()
    expect(flush).toHaveBeenCalledWith(true)
    expect(ipc.managedProfileApply).not.toHaveBeenCalled()

    waiting.resolve(true)
    await pending

    expect(ipc.managedProfileApply).toHaveBeenCalledWith('raw-profile', { kind: 'file', value: '/tmp/profile.json' })
    expect(order).toEqual(['apply', 'reload'])
    expect(state.managedProfileBusy.value).toBe(false)
    expect(showError).not.toHaveBeenCalled()
    expect(showSuccess).toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(1)
  })

  it('flushes before clearing the managed profile', async () => {
    const { state, flush, showSuccess } = createHarness()
    state.managedProfileConfirm.value = { visible: true, mode: 'clear', raw: '', source: null, profile: null }
    const waiting = deferred<boolean>()
    flush.mockReturnValueOnce(waiting.promise)
    ipc.managedProfileClear.mockResolvedValue({ success: true })

    const pending = state.confirmManagedProfileAction()
    expect(flush).toHaveBeenCalledWith(true)
    expect(ipc.managedProfileClear).not.toHaveBeenCalled()

    waiting.resolve(true)
    await pending

    expect(ipc.managedProfileClear).toHaveBeenCalledTimes(1)
    expect(ipc.managedProfileApply).not.toHaveBeenCalled()
    expect(showSuccess).toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(1)
  })

  it('flushes before refreshing the managed profile', async () => {
    const { state, flush, showSuccess } = createHarness()
    const waiting = deferred<boolean>()
    flush.mockReturnValueOnce(waiting.promise)
    ipc.managedProfileRefresh.mockResolvedValue({ success: true })

    const pending = state.refreshManagedProfile()
    expect(flush).toHaveBeenCalledWith(true)
    expect(ipc.managedProfileRefresh).not.toHaveBeenCalled()

    waiting.resolve(true)
    await pending

    expect(ipc.managedProfileRefresh).toHaveBeenCalledTimes(1)
    expect(ipc.reloadConfig).toHaveBeenCalledTimes(1)
    expect(state.managedProfileBusy.value).toBe(false)
    expect(showSuccess).toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(1)
  })
})
