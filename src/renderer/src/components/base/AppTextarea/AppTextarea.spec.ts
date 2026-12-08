// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AppTextarea from './AppTextarea.vue'

describe('AppTextarea', () => {
  it('emits input values and exposes invalid state', async () => {
    const wrapper = mount(AppTextarea, { props: { modelValue: '', invalid: true } })
    await wrapper.find('textarea').setValue('hello')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['hello'])
    expect(wrapper.find('textarea').attributes('aria-invalid')).toBe('true')
  })
})
