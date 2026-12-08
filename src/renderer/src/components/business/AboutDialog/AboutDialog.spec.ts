// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import AboutDialog from './AboutDialog.vue'

vi.mock('@/ipc', () => ({
  getPackageInfo: vi.fn(async () => ({ name: 'NToolBox', version: '1.0.0' })),
  openExternal: vi.fn(async () => true)
}))

describe('AboutDialog', () => {
  it('renders and emits close', async () => {
    const wrapper = mount(AboutDialog, { props: { visible: true }, attachTo: document.body })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(document.body.textContent).toContain('NToolBox')
    const close = document.body.querySelector('button[aria-label="关闭"]')
    close?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })
})
