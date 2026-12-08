// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SplitPicker from './SplitPicker.vue'

describe('SplitPicker', () => {
  it('opens the split menu and emits open-split', async () => {
    const wrapper = mount(SplitPicker, {
      props: { currentPath: '/chat', secondaryPath: '' },
      attachTo: document.body
    })
    await wrapper.find('button[aria-haspopup="menu"]').trigger('click')
    await new Promise((resolve) => setTimeout(resolve, 0))
    const items = document.body.querySelectorAll('[role="menuitem"]')
    expect(items.length).toBeGreaterThan(0)
    items[0].dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('open-split')?.[0]).toBeTruthy()
    wrapper.unmount()
  })
})
