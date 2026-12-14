// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, reactive } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import * as ipc from '@/ipc'
import { createSettingsState } from '@/views/settings/settingsState'

const configLoader = vi.hoisted(() => ({
  loadSettingsConfig: vi.fn(async (deps: any) => {
    deps.initTabFromQuery()
    deps.seedAutoSaveStates(deps.AUTO_SAVE_KINDS)
    deps.markAutoSaveReady()
  })
}))

vi.mock('@/views/settings/state/configLoader', () => configLoader)

vi.mock('@/ipc', async (importOriginal) => {
  const actual = await importOriginal<Record<string, any>>()
  const mocked: Record<string, any> = {}
  for (const [key, value] of Object.entries(actual)) {
    mocked[key] = typeof value === 'function' ? vi.fn() : value
  }
  mocked.platform = 'linux'
  return mocked
})

const mountedWrappers: Array<{ unmount: () => void }> = []

function mountSettings(query: Record<string, any> = {}) {
  let state: any = null
  const route = reactive({ query: { ...query } })
  const router = { replace: vi.fn(async () => undefined) }
  const wrapper = mount(
    defineComponent({
      setup() {
        state = createSettingsState({ route, router })
        return () => h('div')
      }
    })
  )
  mountedWrappers.push(wrapper)
  return { state, route, router, wrapper }
}

function addCustomProvider(harness: ReturnType<typeof mountSettings>) {
  const type = harness.state.addCustomProvider()
  const provider = harness.state.visibleProviders.value.find((item: any) => item.type === type)
  if (!type || !provider) throw new Error('custom provider was not created')

  provider.name = 'Test API'
  harness.state.aiApiKeys.value = { ...harness.state.aiApiKeys.value, [type]: 'sk-test' }
  harness.state.aiBaseUrls.value = { ...harness.state.aiBaseUrls.value, [type]: 'https://example.test/v1' }
  harness.state.modelConfigs.value = {
    ...harness.state.modelConfigs.value,
    [type]: {
      default: 'model-1',
      models: [
        { id: 'model-1', name: 'Model 1', inputTypes: ['text'] },
        { id: 'model-2', name: 'Model 2', inputTypes: ['text'] }
      ]
    }
  }
  harness.state.aiProvider.value = type
  return { type, provider }
}

describe('settings state integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(ipc.patchConfig).mockResolvedValue(true)
    vi.mocked(ipc.reloadConfig).mockResolvedValue(undefined)
    vi.mocked(ipc.getAiProviders).mockResolvedValue([])
  })

  afterEach(async () => {
    for (const wrapper of mountedWrappers.splice(0)) {
      wrapper.unmount()
    }
    await flushPromises()
  })

  it('applies an initial tab query through the real load lifecycle chain', async () => {
    const harness = mountSettings({ tab: 'mcp' })
    await flushPromises()

    expect(harness.state.activeTab.value).toBe('extensions')
  })

  it('saves a changed general payload through the real port and auto-save when switching tabs', async () => {
    const harness = mountSettings({ tab: 'general' })
    await flushPromises()
    const patchConfig = vi.mocked(ipc.patchConfig)
    expect(patchConfig).not.toHaveBeenCalled()

    const nextAutoUpdate = !harness.state.autoUpdate.value
    harness.state.autoUpdate.value = nextAutoUpdate
    await nextTick()
    expect(patchConfig).not.toHaveBeenCalled()

    harness.state.selectTab('api')
    await flushPromises()

    expect(harness.state.activeTab.value).toBe('api')
    expect(patchConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ auto_update: nextAutoUpdate })
      }),
      expect.anything()
    )
  })

  it('passes the last saved per-kind snapshot as the delta base', async () => {
    const harness = mountSettings({ tab: 'general' })
    await flushPromises()
    const previousAutoUpdate = harness.state.autoUpdate.value
    const nextAutoUpdate = !previousAutoUpdate
    harness.state.autoUpdate.value = nextAutoUpdate
    await nextTick()

    harness.state.selectTab('api')
    await flushPromises()

    const [payload, base] = vi.mocked(ipc.patchConfig).mock.calls[0] as any[]
    expect(payload.update.auto_update).toBe(nextAutoUpdate)
    expect(base.update.auto_update).toBe(previousAutoUpdate)
  })

  it('auto-saves a valid clipboard limit and ignores an invalid draft', async () => {
    const harness = mountSettings({ tab: 'general' })
    await flushPromises()
    const patchConfig = vi.mocked(ipc.patchConfig)

    harness.state.clipboardMaxEntriesModel.value = '500'
    await nextTick()
    harness.state.selectTab('api')
    await flushPromises()

    expect(patchConfig).toHaveBeenCalledTimes(1)
    expect(patchConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        clipboard_history: { persist: true, max_entries: 500 }
      }),
      expect.anything()
    )

    harness.state.selectTab('general')
    await flushPromises()
    patchConfig.mockClear()
    harness.state.clipboardMaxEntriesModel.value = 'not-a-number'
    await nextTick()
    harness.state.selectTab('api')
    await flushPromises()

    expect(patchConfig).not.toHaveBeenCalled()
  })

  it('awaits the auto-save flush before closing the settings window', async () => {
    const harness = mountSettings({ tab: 'general' })
    await flushPromises()
    const order: string[] = []
    vi.mocked(ipc.patchConfig).mockImplementation(async () => {
      order.push('save')
      return true
    })
    vi.mocked(ipc.windowClose).mockImplementation(() => {
      order.push('close')
    })

    harness.state.autoUpdate.value = !harness.state.autoUpdate.value
    await nextTick()
    await harness.state.closeWindow()

    expect(order).toEqual(['save', 'close'])
    expect(ipc.patchConfig).toHaveBeenCalledTimes(1)
    expect(ipc.windowClose).toHaveBeenCalledTimes(1)
  })

  it('exposes automatic persistence of a chat default model selection through the auto-save queue', async () => {
    const harness = mountSettings({ tab: 'api' })
    await flushPromises()
    const { type } = addCustomProvider(harness)
    await nextTick()
    await flushPromises()
    vi.mocked(ipc.patchConfig).mockClear()

    harness.state.aiProviderModel.value = `${type}:model-2`
    await nextTick()
    await flushPromises()

    expect(ipc.patchConfig).toHaveBeenCalledTimes(1)
    expect(ipc.patchConfig).toHaveBeenCalledWith(
      {
        ai: {
          provider: type,
          models: expect.objectContaining({
            [type]: expect.objectContaining({ default: 'model-2' })
          })
        }
      },
      {
        ai: {
          provider: type,
          models: expect.objectContaining({
            [type]: expect.objectContaining({ default: 'model-1' })
          })
        }
      }
    )
  })

  it('saves pending model-kind fields before persisting a chat model selection', async () => {
    const harness = mountSettings({ tab: 'api' })
    await flushPromises()
    const { type } = addCustomProvider(harness)
    await nextTick()
    await flushPromises()
    vi.mocked(ipc.patchConfig).mockClear()

    harness.state.aiTimeout.value = '120'
    harness.state.aiProviderModel.value = `${type}:model-2`
    await nextTick()
    await flushPromises()
    expect(ipc.patchConfig).toHaveBeenCalledTimes(2)
    expect(ipc.patchConfig.mock.calls[0][0].ai.timeout).toBe(120)
    expect(ipc.patchConfig.mock.calls[1][0].ai.models[type].default).toBe('model-2')

    harness.state.selectTab('general')
    await flushPromises()

    expect(ipc.patchConfig).toHaveBeenCalledTimes(2)
    expect(harness.state.activeTab.value).toBe('general')
  })

  it('flushes pending model-kind fields before writing a provider card', async () => {
    const harness = mountSettings({ tab: 'api' })
    await flushPromises()
    const { type, provider } = addCustomProvider(harness)
    await nextTick()
    await flushPromises()
    vi.mocked(ipc.patchConfig).mockClear()

    harness.state.aiTimeout.value = '120'
    await harness.state.saveProviderCard(provider)
    expect(ipc.patchConfig).toHaveBeenCalledTimes(2)
    expect(ipc.patchConfig.mock.calls[0][0].ai.timeout).toBe(120)
    expect(ipc.patchConfig.mock.calls[1][0].ai.keys[type]).toBe('sk-test')
    expect(ipc.patchConfig.mock.calls[1][0].ai.timeout).toBeUndefined()

    harness.state.selectTab('general')
    await flushPromises()

    expect(ipc.patchConfig).toHaveBeenCalledTimes(2)
    expect(harness.state.activeTab.value).toBe('general')
  })

  it('flushes pending model-kind fields before removing a saved provider', async () => {
    const harness = mountSettings({ tab: 'api' })
    await flushPromises()
    const { type, provider } = addCustomProvider(harness)
    await nextTick()
    await flushPromises()
    await harness.state.saveProviderCard(provider)
    await nextTick()
    await flushPromises()
    vi.mocked(ipc.patchConfig).mockClear()

    harness.state.aiTimeout.value = '120'
    harness.state.removeProviderTarget.value = type
    await harness.state.confirmRemoveProvider()

    expect(ipc.patchConfig).toHaveBeenCalledTimes(2)
    expect(ipc.patchConfig.mock.calls[0][0].ai.timeout).toBe(120)
    expect(ipc.patchConfig.mock.calls[1][0].ai.keys[type]).toBe('')
    expect(ipc.patchConfig.mock.calls[1][0].ai.models[type]).toEqual({ default: '', models: [] })
    expect(harness.state.removeProviderTarget.value).toBe('')
  })
})
