// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ModalLayer from './ModalLayer.vue'

describe('ModalLayer', () => {
  it('emits close on Escape when visible', async () => {
    const wrapper = mount(ModalLayer, {
      props: { visible: true, inline: true },
      slots: { default: '<div>Dialog</div>' }
    })
    await wrapper.vm.$nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})
