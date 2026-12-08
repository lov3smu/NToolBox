// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import InlineAiDialog from './InlineAiDialog.vue'

vi.mock('@/ipc', () => ({ inlineAi: vi.fn(), cancelInlineAi: vi.fn() }))

describe('InlineAiDialog', () => {
  it('renders selected text and emits close', async () => {
    const wrapper = mount(InlineAiDialog, {
      props: { visible: true, text: 'hello' },
      global: { directives: { 'modal-shell': {} } },
      attachTo: document.body
    })
    expect(document.body.textContent).toContain('hello')
    const close = document.body.querySelector('button[title="关闭"]')
    close?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })
})
