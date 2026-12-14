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

const mountedWrappers: Array<{ wrapper: any }> = []
const removeCloseListener = vi.fn()
let closeHandler: (() => Promise<void>) | null = null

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
  mountedWrappers.push({ wrapper })
  return { state, route, router, wrapper }
}

describe('settings close handshake', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    closeHandler = null
    removeCloseListener.mockClear()
    vi.mocked(ipc.onSettingsCloseRequested).mockImplementation((handler: any) => {
      closeHandler = handler
      return removeCloseListener
    })
    vi.mocked(ipc.patchConfig).mockResolvedValue(true)
    vi.mocked(ipc.windowClose).mockResolvedValue(true)
    vi.mocked(ipc.getAiProviders).mockResolvedValue([])
  })

  afterEach(async () => {
    for (const { wrapper } of mountedWrappers.splice(0)) wrapper.unmount()
    await flushPromises()
  })

  it('flushes the pending auto-save before closing through windowClose', async () => {
    const harness = mountSettings({ tab: 'general' })
    await flushPromises()
    expect(closeHandler).not.toBeNull()
    const nextAutoUpdate = !harness.state.autoUpdate.value
    harness.state.autoUpdate.value = nextAutoUpdate
    await nextTick()

    const order: string[] = []
    vi.mocked(ipc.patchConfig).mockImplementation(async () => {
      order.push('save')
      return true
    })
    vi.mocked(ipc.windowClose).mockImplementation(async () => {
      order.push('close')
      return true
    })
    vi.mocked(ipc.patchConfig).mockClear()

    await closeHandler?.()

    expect(order).toEqual(['save', 'close'])
    expect(ipc.patchConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ auto_update: nextAutoUpdate })
      }),
      expect.anything()
    )
    expect(ipc.windowClose).toHaveBeenCalledTimes(1)
  })

  it('still closes when the pending save fails', async () => {
    const harness = mountSettings({ tab: 'general' })
    await flushPromises()
    harness.state.autoUpdate.value = !harness.state.autoUpdate.value
    await nextTick()
    vi.mocked(ipc.patchConfig).mockRejectedValue(new Error('offline'))
    vi.mocked(ipc.windowClose).mockClear()

    await closeHandler?.()

    expect(ipc.patchConfig).toHaveBeenCalledTimes(1)
    expect(ipc.windowClose).toHaveBeenCalledTimes(1)
  })

  it('removes its close listener on unmount', async () => {
    const harness = mountSettings({ tab: 'general' })
    await flushPromises()
    expect(closeHandler).not.toBeNull()

    const index = mountedWrappers.findIndex((entry) => entry.wrapper === harness.wrapper)
    if (index >= 0) mountedWrappers.splice(index, 1)
    harness.wrapper.unmount()

    expect(removeCloseListener).toHaveBeenCalledTimes(1)
  })
})
