// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import AppTitleBar from './AppTitleBar.vue'

vi.mock('@/ipc', () => ({
  getConfig: vi.fn(async () => ({ shortcuts: {} })),
  menuAction: vi.fn(),
  onConfigChanged: vi.fn(() => () => {}),
  onWindowFullscreen: vi.fn(() => () => {}),
  openSettings: vi.fn(),
  platform: 'linux',
  windowClose: vi.fn(),
  windowIsFullscreen: vi.fn(async () => false),
  windowMinimize: vi.fn(),
  windowToggleMaximize: vi.fn()
}))
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal()),
  useRouter: () => ({
    options: { history: { state: {} } },
    afterEach: () => () => {},
    back: vi.fn(),
    forward: vi.fn(),
    push: vi.fn()
  })
}))

describe('AppTitleBar', () => {
  it('renders menus and window controls placeholder', async () => {
    const wrapper = mount(AppTitleBar, {
      global: {
        directives: { 'clamp-viewport': {} },
        stubs: { NotificationCenter: true, WindowControls: true }
      }
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(wrapper.find('header').exists()).toBe(true)
    expect(wrapper.text()).toContain('文件')
    expect(wrapper.find('[aria-label="返回上一页"]').attributes('disabled')).toBeDefined()
  })
})
