// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { mount } from '@vue/test-utils'
import ModulesPanel from './ModulesPanel.vue'

const mocks = vi.hoisted(() => ({
  patchConfig: vi.fn(async () => true),
  pluginsList: vi.fn(async () => [
    {
      name: 'demo',
      enabled: true,
      modules: [{ id: 'note', title: '快捷笔记', description: '示例模块' }]
    }
  ]),
  showError: vi.fn(),
  showSuccess: vi.fn(),
  showWarning: vi.fn(),
  config: null as any
}))

mocks.config = ref({ app: { disabled_modules: [], disabled_plugin_modules: [] as string[] } })

vi.mock('@/ipc', () => ({ patchConfig: mocks.patchConfig, pluginsList: mocks.pluginsList }))
vi.mock('@/composables', () => ({
  useConfig: () => ({ config: mocks.config }),
  useToast: () => ({
    showError: mocks.showError,
    showSuccess: mocks.showSuccess,
    showWarning: mocks.showWarning
  })
}))

describe('ModulesPanel', () => {
  it('lists plugin modules and persists per-module disablement', async () => {
    const wrapper = mount(ModulesPanel)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(wrapper.text()).toContain('工具模块')
    expect(wrapper.text()).toContain('插件模块')
    expect(wrapper.text()).toContain('快捷笔记')
    expect(wrapper.text()).toContain('示例模块')
    mocks.patchConfig.mockClear()
    const toggle = wrapper.find('input[aria-label="快捷笔记"]')
    expect(toggle.exists()).toBe(true)
    await toggle.setValue(false)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mocks.patchConfig).toHaveBeenCalledWith({ app: { disabled_plugin_modules: ['demo/note'] } })
  })
})
