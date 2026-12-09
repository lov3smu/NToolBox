// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AppRangeSlider from './AppRangeSlider.vue'

describe('AppRangeSlider', () => {
  it('emits a number when the model is numeric', async () => {
    const wrapper = mount(AppRangeSlider, { props: { modelValue: 10 } })
    await wrapper.find('input').setValue('42')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([42])
  })
})
