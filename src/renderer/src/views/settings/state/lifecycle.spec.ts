// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createSettingsLifecycle } from './lifecycle'

const moduleMocks = vi.hoisted(() => ({
  configLoader: { loadSettingsConfig: vi.fn(async () => undefined) },
  background: { syncBackgroundImage: vi.fn() }
}))

vi.mock('./configLoader', () => moduleMocks.configLoader)
vi.mock('@/utils/background', () => moduleMocks.background)

const activeHarnesses: Array<{ unmount: () => void }> = []

function mountLifecycle() {
  const platform = ref('')
  const showError = vi.fn()
  const preferencesState = { platform, preferencesOnly: 'preferences' }
  const appearanceState = { appearanceOnly: 'appearance' }
  const providerState = { initModelConfigs: vi.fn(), providerOnly: 'provider' }
  const syncState = { loadManagedProfileInfo: vi.fn(), loadSyncInfo: vi.fn() }
  const navigationState = { initTabFromQuery: vi.fn(), dispose: vi.fn() }
  const autoSaveState = {
    disposeExternalConfigWatch: vi.fn(),
    disposeSettingsCloseListener: vi.fn(),
    flushAutoSave: vi.fn(async () => true),
    autoSaveKind: vi.fn(() => 'general'),
    refreshAiBudgetStatus: vi.fn(),
    seedAutoSaveStates: vi.fn(),
    markAutoSaveReady: vi.fn(),
    AUTO_SAVE_KINDS: ['general']
  }
  let lifecycle: ReturnType<typeof createSettingsLifecycle>
  const wrapper = mount(
    defineComponent({
      setup() {
        lifecycle = createSettingsLifecycle()
        lifecycle.start({
          platform,
          showError,
          preferencesState,
          appearanceState,
          providerState,
          syncState,
          navigationState,
          autoSaveState
        })
        return () => h('div')
      }
    })
  )
  let unmounted = false
  const harness = {
    wrapper,
    lifecycle: lifecycle!,
    platform,
    showError,
    preferencesState,
    appearanceState,
    providerState,
    syncState,
    navigationState,
    autoSaveState,
    unmount: () => {
      if (unmounted) return
      unmounted = true
      wrapper.unmount()
    }
  }
  activeHarnesses.push(harness)
  return harness
}

describe('createSettingsLifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    moduleMocks.configLoader.loadSettingsConfig.mockResolvedValue(undefined)
  })

  afterEach(() => {
    for (const harness of activeHarnesses.splice(0)) harness.unmount()
  })

  it('sets the platform and loads config with spread state and explicit callbacks on mount', async () => {
    let platformAtLoad = ''
    moduleMocks.configLoader.loadSettingsConfig.mockImplementationOnce(async (deps: any) => {
      platformAtLoad = deps.platform.value
    })

    const harness = mountLifecycle()
    await flushPromises()

    expect(harness.platform.value).toBe(navigator.platform.toLowerCase())
    expect(platformAtLoad).toBe(navigator.platform.toLowerCase())
    expect(moduleMocks.configLoader.loadSettingsConfig).toHaveBeenCalledTimes(1)

    const deps = moduleMocks.configLoader.loadSettingsConfig.mock.calls[0][0]
    expect(deps).toMatchObject({
      preferencesOnly: 'preferences',
      appearanceOnly: 'appearance',
      providerOnly: 'provider'
    })
    expect(deps.platform).toBe(harness.platform)
    expect(deps.initTabFromQuery).toBe(harness.navigationState.initTabFromQuery)
    expect(deps.showError).toBe(harness.showError)
    expect(deps.loadManagedProfileInfo).toBe(harness.syncState.loadManagedProfileInfo)
    expect(deps.loadSyncInfo).toBe(harness.syncState.loadSyncInfo)
    expect(deps.refreshAiBudgetStatus).toBe(harness.autoSaveState.refreshAiBudgetStatus)
    expect(deps.syncBackgroundImage).toBe(moduleMocks.background.syncBackgroundImage)
    expect(deps.initModelConfigs).toBe(harness.providerState.initModelConfigs)
    expect(deps.seedAutoSaveStates).toBe(harness.autoSaveState.seedAutoSaveStates)
    expect(deps.markAutoSaveReady).toBe(harness.autoSaveState.markAutoSaveReady)
    expect(deps.autoSaveIo).toBe(harness.lifecycle.io)
    expect(deps.AUTO_SAVE_KINDS).toBe(harness.autoSaveState.AUTO_SAVE_KINDS)
  })

  it('binds the stable save port to autoSaveState when started', async () => {
    const harness = mountLifecycle()
    await flushPromises()

    await expect(harness.lifecycle.flush(true, 'network')).resolves.toBe(true)
    expect(harness.autoSaveState.flushAutoSave).toHaveBeenCalledWith(true, 'network')
    expect(harness.lifecycle.getKind()).toBe('general')

    harness.autoSaveState.autoSaveKind.mockReturnValue('assistant')
    expect(harness.lifecycle.getKind()).toBe('assistant')
  })

  it('disposes navigation before flushing the current kind on unmount', async () => {
    const harness = mountLifecycle()
    await flushPromises()
    const order: string[] = []
    harness.navigationState.dispose.mockImplementation(() => {
      order.push('dispose')
    })
    harness.autoSaveState.flushAutoSave.mockImplementation(async () => {
      order.push('flush')
      return true
    })
    harness.autoSaveState.disposeExternalConfigWatch.mockImplementation(() => {
      order.push('config-watch')
    })
    harness.autoSaveState.disposeSettingsCloseListener.mockImplementation(() => {
      order.push('settings-close')
    })
    harness.autoSaveState.autoSaveKind.mockReturnValue('shortcuts')

    harness.unmount()

    expect(order).toEqual(['config-watch', 'settings-close', 'dispose', 'flush'])
    expect(harness.autoSaveState.flushAutoSave).toHaveBeenCalledWith(false, 'shortcuts')
  })
})
