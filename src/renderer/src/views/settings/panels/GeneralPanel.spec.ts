// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, provide, reactive } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import * as ipc from '@/ipc'
import GeneralPanel from './GeneralPanel.vue'
import { createSettingsState } from '../settingsState'
import { SETTINGS_CONTEXT } from '../settingsContext'

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<Record<string, any>>()
  return {
    ...actual,
    useRouter: () => ({ push: vi.fn(async () => undefined) })
  }
})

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

function mountGeneralPanel() {
  let state: any = null
  const route = reactive({ query: { tab: 'general' } })
  const router = { replace: vi.fn(async () => undefined) }
  const wrapper = mount(
    defineComponent({
      setup() {
        state = createSettingsState({ route, router })
        provide(SETTINGS_CONTEXT, state)
        return () => h(GeneralPanel)
      }
    })
  )
  mountedWrappers.push(wrapper)
  return { wrapper, state }
}

describe('GeneralPanel clipboard limit', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(ipc.patchConfig).mockResolvedValue(true)
    vi.mocked(ipc.reloadConfig).mockResolvedValue(undefined)
    vi.mocked(ipc.getAiProviders).mockResolvedValue([])
  })

  afterEach(async () => {
    for (const wrapper of mountedWrappers.splice(0)) wrapper.unmount()
    await flushPromises()
  })

  it('uses a free numeric input with the minimum and follows draft, blur, and external refreshes', async () => {
    const { wrapper, state } = mountGeneralPanel()
    await flushPromises()

    const input = wrapper.find('input[type="number"]')
    expect(input.exists()).toBe(true)
    expect(input.attributes('min')).toBe('50')
    expect(input.attributes('step')).toBe('1')
    expect(input.attributes('max')).toBeUndefined()
    expect(state.clipboardMaxEntriesModel.value).toBe('120')

    await input.setValue('500')
    expect(state.clipboardMaxEntriesModel.value).toBe('500')

    await input.setValue('')
    expect(state.clipboardMaxEntriesModel.value).toBe('')

    await input.trigger('blur')
    await nextTick()
    expect(state.clipboardMaxEntriesModel.value).toBe('500')
    expect((input.element as HTMLInputElement).value).toBe('500')
  })
})
