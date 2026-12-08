// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AppColorPicker from './AppColorPicker.vue'

describe('AppColorPicker', () => {
  it('opens the color dialog', async () => {
    const wrapper = mount(AppColorPicker, { props: { modelValue: '#ff0000' }, attachTo: document.body })
    await wrapper.find('button[aria-haspopup="dialog"]').trigger('click')
    expect(document.body.querySelector('[role="dialog"]')).toBeTruthy()
    wrapper.unmount()
  })
})
