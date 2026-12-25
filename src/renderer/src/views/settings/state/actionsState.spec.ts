import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createActionsState } from './actionsState'

const ipc = vi.hoisted(() => ({
  configExport: vi.fn(),
  configImportApply: vi.fn(),
  configImportPick: vi.fn(),
  networkTest: vi.fn(),
  reloadConfig: vi.fn(),
  returnToApp: vi.fn(),
  selectDirectory: vi.fn(),
  selectFile: vi.fn(),
  windowClose: vi.fn(),
  windowMinimize: vi.fn(),
  windowToggleMaximize: vi.fn()
}))

vi.mock('@/ipc', () => ipc)
vi.mock('@/composables', () => ({ openUpdateCenter: vi.fn() }))
vi.mock('@/i18n', () => ({ t: (key: string) => key }))

function deferred<T>() {
  let resolve!: (_value: T | PromiseLike<T>) => void
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

function createHarness() {
  const flushAutoSave = vi.fn(async () => true)
  const showError = vi.fn()
  const showSuccess = vi.fn()
  const configImportConfirm = ref({ visible: false, config: null, summary: null })
  const configTransferBusy = ref(false)
  const state = createActionsState({
    configDrag: ref({ enabled: false, list: '' }),
    configImportConfirm,
    configTransferBusy,
    databaseListRef: ref(null),
    databases: ref([]),
    basePath: ref(''),
    flushAutoSave,
    networkTestResult: ref({}),
    networkTesting: ref(false),
    networkTestUrl: ref(''),
    scriptTypeListRef: ref(null),
    scriptTypes: ref([]),
    showError,
    showSuccess,
    textEditApp: ref('')
  })
  return { state, flushAutoSave, showError, showSuccess, configImportConfirm, configTransferBusy }
}

describe('createActionsState persistence waits', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    ipc.reloadConfig.mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it('flushes before exporting configuration', async () => {
    const { state, flushAutoSave, showSuccess, configTransferBusy } = createHarness()
    const waiting = deferred<boolean>()
    flushAutoSave.mockReturnValueOnce(waiting.promise)
    const order: string[] = []
    ipc.configExport.mockImplementation(async () => {
      order.push('export')
      return { success: true, filePath: '/tmp/settings.json' }
    })

    const pending = state.exportSettingsConfig()
    expect(flushAutoSave).toHaveBeenCalledWith(true)
    expect(order).toEqual([])

    waiting.resolve(true)
    await pending

    expect(order).toEqual(['export'])
    expect(configTransferBusy.value).toBe(false)
    expect(showSuccess).toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('opens the import confirmation without flushing when picking a config file', async () => {
    const { state, flushAutoSave, configImportConfirm, configTransferBusy } = createHarness()
    const pickedConfig = { app: { auto_start: false } }
    const pickedSummary = { providers: 1, connections: 2, mcpServers: 0, shortcuts: 0 }
    ipc.configImportPick.mockResolvedValue({ success: true, config: pickedConfig, summary: pickedSummary })

    await state.pickSettingsConfigImport()

    expect(flushAutoSave).not.toHaveBeenCalled()
    expect(ipc.configImportPick).toHaveBeenCalledTimes(1)
    expect(ipc.reloadConfig).not.toHaveBeenCalled()
    expect(configImportConfirm.value).toMatchObject({
      visible: true,
      config: pickedConfig,
      summary: pickedSummary
    })
    expect(configTransferBusy.value).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('flushes before applying the imported config, reloads, and schedules a page reload', async () => {
    const { state, flushAutoSave, configImportConfirm, configTransferBusy, showSuccess } = createHarness()
    const imported = { app: { auto_start: false } }
    configImportConfirm.value = {
      visible: true,
      config: imported,
      summary: { providers: 1, connections: 2, mcpServers: 0, shortcuts: 0 }
    }
    const waiting = deferred<boolean>()
    flushAutoSave.mockReturnValueOnce(waiting.promise)
    const order: string[] = []
    ipc.configImportApply.mockImplementation(async () => {
      order.push('apply')
      return true
    })
    ipc.reloadConfig.mockImplementation(async () => {
      order.push('reload')
    })

    const pending = state.confirmSettingsConfigImport()
    expect(flushAutoSave).toHaveBeenCalledWith(true)
    expect(ipc.configImportApply).not.toHaveBeenCalled()

    waiting.resolve(true)
    await pending

    expect(ipc.configImportApply).toHaveBeenCalledWith(imported)
    expect(order).toEqual(['apply', 'reload'])
    expect(configImportConfirm.value.config).toBeNull()
    expect(configTransferBusy.value).toBe(false)
    expect(showSuccess).toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(1)
  })
})
