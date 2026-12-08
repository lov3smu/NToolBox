// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AppCheckbox from './AppCheckbox.vue'

describe('AppCheckbox', () => {
  it('toggles a boolean model', async () => {
    const wrapper = mount(AppCheckbox, { props: { modelValue: false } })
    await wrapper.find('input').setValue(true)
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([true])
  })

  it('adds and removes a value from an array model', async () => {
    const wrapper = mount(AppCheckbox, { props: { modelValue: ['a'], value: 'b' } })
    await wrapper.find('input').setValue(true)
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([['a', 'b']])
  })
})
