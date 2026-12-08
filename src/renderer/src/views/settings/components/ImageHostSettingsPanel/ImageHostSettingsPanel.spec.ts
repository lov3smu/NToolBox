// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ImageHostSettingsPanel from './ImageHostSettingsPanel.vue'

vi.mock('@/ipc', () => ({
  imageHostState: vi.fn(async () => ({ providers: [], settings: {} })),
  imageHostTest: vi.fn(async () => ({ success: true })),
  imageHostSaveSettings: vi.fn(async () => ({ success: true })),
  openExternal: vi.fn()
}))

describe('ImageHostSettingsPanel', () => {
  it('renders the image host settings section', async () => {
    const wrapper = mount(ImageHostSettingsPanel)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(wrapper.text()).toContain('图床')
  })
})
