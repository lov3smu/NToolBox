// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AppSwitch from './AppSwitch.vue'

describe('AppSwitch', () => {
  it('emits update:modelValue on change', async () => {
    const wrapper = mount(AppSwitch)
    await wrapper.find('input').setValue(true)
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([true])
  })
})
