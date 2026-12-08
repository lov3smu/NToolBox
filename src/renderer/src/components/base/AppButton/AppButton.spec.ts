// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AppButton from './AppButton.vue'

describe('AppButton', () => {
  it('renders variant, size and native type', () => {
    const wrapper = mount(AppButton, { props: { variant: 'danger', size: 'sm', type: 'submit' } })
    expect(wrapper.classes()).toContain('btn')
    expect(wrapper.classes()).toContain('btn-danger')
    expect(wrapper.classes()).toContain('btn-sm')
    expect(wrapper.attributes('type')).toBe('submit')
  })

  it('renders the icon variant', () => {
    const wrapper = mount(AppButton, { props: { icon: true, variant: 'danger' } })
    expect(wrapper.classes()).toContain('btn-icon')
    expect(wrapper.classes()).toContain('btn-icon-danger')
  })
})
