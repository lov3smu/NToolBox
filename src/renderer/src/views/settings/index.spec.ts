// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { shallowMount } from '@vue/test-utils'
import Settings from './index.vue'

const mocks = vi.hoisted(() => ({
  createSettingsState: vi.fn(),
  route: { query: {} as Record<string, any> },
  router: { replace: vi.fn(async () => undefined) }
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<Record<string, any>>()
  return {
    ...actual,
    useRoute: () => mocks.route,
    useRouter: () => mocks.router
  }
})
vi.mock('./settingsState', () => ({ createSettingsState: mocks.createSettingsState }))

function createFakeSettingsState() {
  const settingsContentRef = ref<any>(null)
  return {
    activeMeta: ref({ title: '通用', description: '通用设置' }),
    activeTab: ref('general'),
    canGoBackTab: ref(false),
    canGoForwardTab: ref(false),
    closeWindow: vi.fn(),
    goBackTab: vi.fn(),
    goForwardTab: vi.fn(),
    isMac: false,
    leaveSettings: vi.fn(),
    menuCollapsed: ref(false),
    menuItems: [{ id: 'general', text: '通用', keywords: 'general 通用' }],
    minimizeWindow: vi.fn(),
    onSettingsFocusOut: vi.fn(),
    onSettingsSidebarKeydown: vi.fn(),
    selectTab: vi.fn(),
    settingsContentRef,
    settingsSidebarResizing: ref(false),
    settingsSidebarWidth: ref(176),
    startSettingsSidebarResize: vi.fn(),
    toggleMaximizeWindow: vi.fn()
  }
}

let wrapper: ReturnType<typeof shallowMount> | null = null

beforeEach(() => {
  vi.clearAllMocks()
  mocks.route.query = {}
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('settings page', () => {
  it('binds the content wrapper to the shared settingsContentRef', async () => {
    const state = createFakeSettingsState()
    mocks.createSettingsState.mockReturnValue(state)

    wrapper = shallowMount(Settings)
    await nextTick()

    expect(wrapper.find('.settings-content').exists()).toBe(true)
    expect(state.settingsContentRef.value).toBe(wrapper.find('.settings-content').element)
  })
})
