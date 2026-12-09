// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SettingModelPicker from './SettingModelPicker.vue'

describe('SettingModelPicker', () => {
  it('opens options and emits the selected value', async () => {
    const wrapper = mount(SettingModelPicker, {
      props: { modelValue: '', options: [{ value: 'a', label: 'A' }] },
      attachTo: document.body
    })
    await wrapper.find('.setting-combo-toggle').trigger('click')
    const option = document.body.querySelector('[role="option"]')
    option?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['a'])
    wrapper.unmount()
  })
})
