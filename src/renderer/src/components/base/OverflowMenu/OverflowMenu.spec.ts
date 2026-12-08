// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { h } from 'vue'
import OverflowMenu from './OverflowMenu.vue'

describe('OverflowMenu', () => {
  it('opens the menu and emits select', async () => {
    const wrapper = mount(OverflowMenu, {
      props: {
        items: [
          { key: 'copy', label: 'Copy' },
          { key: 'delete', label: 'Delete', danger: true }
        ]
      },
      slots: { trigger: ({ toggle }: any) => h('button', { class: 'trigger', onClick: toggle }, 'Open') },
      global: { directives: { 'clamp-viewport': {} } },
      attachTo: document.body
    })
    await wrapper.find('.trigger').trigger('click')
    await wrapper.vm.$nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    const items = document.body.querySelectorAll('[role="menuitem"]')
    expect(items.length).toBe(2)
    items[0].dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('select')?.[0]).toEqual([{ key: 'copy', label: 'Copy' }])
    wrapper.unmount()
  })
})
