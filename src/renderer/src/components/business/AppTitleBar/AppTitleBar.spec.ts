// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { PLUGIN_DEVELOPMENT_HELP_PATH } from '@shared/help'
import AppTitleBar from './AppTitleBar.vue'

const routerPush = vi.hoisted(() => vi.fn())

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
    push: routerPush
  })
}))

function mountTitleBar() {
  return mount(AppTitleBar, {
    global: {
      directives: { 'clamp-viewport': {} },
      stubs: { NotificationCenter: true, WindowControls: true }
    }
  })
}

describe('AppTitleBar', () => {
  it('renders menus and window controls placeholder', async () => {
    const wrapper = mountTitleBar()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(wrapper.find('header').exists()).toBe(true)
    expect(wrapper.text()).toContain('文件')
    expect(wrapper.find('[aria-label="返回上一页"]').attributes('disabled')).toBeDefined()
  })

  it('opens the plugin development guide from the Help menu', async () => {
    routerPush.mockClear()
    const wrapper = mountTitleBar()
    await new Promise((resolve) => setTimeout(resolve, 0))
    const trigger = wrapper.findAll('button[aria-haspopup="menu"]').find((button) => button.text().trim() === '帮助')
    expect(trigger).toBeTruthy()
    await trigger.trigger('click')
    await nextTick()
    const item = wrapper.findAll('[role="menuitem"]').find((button) => button.text().includes('插件开发说明'))
    expect(item).toBeTruthy()
    await item.trigger('click')
    expect(routerPush).toHaveBeenCalledWith(PLUGIN_DEVELOPMENT_HELP_PATH)
  })
})
