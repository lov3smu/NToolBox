// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ImageHostSettingsPanel from './ImageHostSettingsPanel.vue'

vi.mock('@/ipc', () => ({
  imageHostState: vi.fn(async () => ({ providers: [], settings: {} })),
  imageHostTest: vi.fn(async () => ({ success: true })),
  imageHostSaveSettings: vi.fn(async (payload) => ({ success: true, settings: payload })),
  openExternal: vi.fn(),
  pluginsList: vi.fn(async () => [
    {
      name: 'image-host-provider',
      enabled: true,
      providers: [
        {
          id: 'zerozero',
          kind: 'image-host',
          name: '0x0.st',
          description: '临时图床',
          url: 'https://0x0.st',
          field: 'file'
        }
      ]
    }
  ])
}))

describe('ImageHostSettingsPanel', () => {
  it('renders the image host settings section', async () => {
    const wrapper = mount(ImageHostSettingsPanel)
    await flushPromises()
    expect(wrapper.text()).toContain('图床')
    expect(wrapper.text()).toContain('插件图床 Provider')
    expect(wrapper.text()).toContain('0x0.st')
    const applyButton = wrapper.findAll('button').find((button) => button.text().includes('填入并启用'))
    expect(applyButton).toBeTruthy()
    await applyButton.trigger('click')
    await flushPromises()
    const confirmButton = document.body.querySelector('[data-testid="message-actions"] button:last-child')
    expect(confirmButton).toBeTruthy()
    confirmButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()
    const urlInput = wrapper.find('input[placeholder="https://example.com/api/upload"]')
    expect((urlInput.element as HTMLInputElement).value).toBe('https://0x0.st')
  })
})
