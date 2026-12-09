// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SendToMenu from './SendToMenu.vue'

describe('SendToMenu', () => {
  it('renders available targets and emits close on Escape', async () => {
    const wrapper = mount(SendToMenu, {
      props: {
        visible: true,
        x: 10,
        y: 10,
        resource: { kind: 'text', title: 'Hello', text: 'hello' }
      },
      global: { directives: { 'clamp-viewport': {} } },
      attachTo: document.body
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(document.body.textContent).toContain('发送到')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })
})
