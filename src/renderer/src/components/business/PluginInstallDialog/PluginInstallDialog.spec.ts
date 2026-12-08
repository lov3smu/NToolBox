// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import PluginInstallDialog from './PluginInstallDialog.vue'

vi.mock('@/ipc', () => ({
  extensionsInstallSource: vi.fn(async () => ({ success: true })),
  pluginsInstallSource: vi.fn(async () => ({ success: true }))
}))

describe('PluginInstallDialog', () => {
  it('renders and requests close', async () => {
    const wrapper = mount(PluginInstallDialog, { props: { visible: true, kind: 'plugin' }, attachTo: document.body })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(document.body.textContent).toContain('安装')
    const close = document.body.querySelector('button[title="关闭"]')
    close?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })
})
