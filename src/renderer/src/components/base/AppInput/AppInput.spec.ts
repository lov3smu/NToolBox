// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AppInput from '@/components/base/AppInput/AppInput.vue'

let wrapper = null

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

describe('AppInput', () => {
  it('emits update:modelValue on typing', async () => {
    wrapper = mount(AppInput, { props: { modelValue: '' }, attachTo: document.body })
    await wrapper.find('input').setValue('hello')
    expect(wrapper.emitted('update:modelValue')[0]).toEqual(['hello'])
  })

  it('applies model modifiers to emitted values', async () => {
    wrapper = mount(AppInput, {
      props: { modelValue: '', modelModifiers: { trim: true } },
      attachTo: document.body
    })
    await wrapper.find('input').setValue('  padded  ')
    expect(wrapper.emitted('update:modelValue')[0]).toEqual(['padded'])
  })

  it('renders a clear button only for a filled clearable input and clears the value', async () => {
    wrapper = mount(AppInput, {
      props: { modelValue: 'abc', clearable: true },
      attachTo: document.body
    })
    const clear = wrapper.find('[aria-label="清除"]')
    expect(clear.exists()).toBe(true)
    await clear.trigger('click')
    expect(wrapper.emitted('update:modelValue')[0]).toEqual([''])
    expect(wrapper.emitted('clear')).toHaveLength(1)

    const empty = mount(AppInput, { props: { modelValue: '', clearable: true } })
    expect(empty.find('[aria-label="清除"]').exists()).toBe(false)
    empty.unmount()
  })

  it('passes through disabled and placeholder attributes', () => {
    wrapper = mount(AppInput, {
      props: { modelValue: '' },
      attrs: { disabled: true, placeholder: '搜索' }
    })
    const input = wrapper.find('input')
    expect(input.attributes('disabled')).toBeDefined()
    expect(input.attributes('placeholder')).toBe('搜索')
  })
})
