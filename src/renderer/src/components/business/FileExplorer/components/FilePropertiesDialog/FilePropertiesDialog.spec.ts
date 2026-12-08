// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import FilePropertiesDialog from './FilePropertiesDialog.vue'

describe('FilePropertiesDialog', () => {
  it('renders metadata and emits close', async () => {
    const wrapper = mount(FilePropertiesDialog, {
      props: { visible: true, info: { name: 'a.txt', type: 'file', location: '/tmp', size: 10 } },
      global: { directives: { 'clamp-viewport': {} } },
      attachTo: document.body
    })
    expect(document.body.textContent).toContain('a.txt')
    const close = document.body.querySelector('button[title="关闭"]')
    close?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })
})
