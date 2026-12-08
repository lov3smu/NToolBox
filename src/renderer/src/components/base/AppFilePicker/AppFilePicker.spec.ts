// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import AppFilePicker from './AppFilePicker.vue'

describe('AppFilePicker', () => {
  it('delegates click and reset to the input', () => {
    const wrapper = mount(AppFilePicker)
    const input = wrapper.find('input').element
    const click = vi.spyOn(input, 'click').mockImplementation(() => {})
    wrapper.vm.click()
    expect(click).toHaveBeenCalled()
    wrapper.vm.reset()
    expect(input.value).toBe('')
  })
})
