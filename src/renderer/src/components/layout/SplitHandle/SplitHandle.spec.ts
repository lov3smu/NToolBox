// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SplitHandle from './SplitHandle.vue'

describe('SplitHandle', () => {
  it('exposes separator semantics and orientation', () => {
    const wrapper = mount(SplitHandle, { props: { orientation: 'horizontal', label: 'Resize' } })
    expect(wrapper.attributes('role')).toBe('separator')
    expect(wrapper.attributes('aria-orientation')).toBe('horizontal')
    expect(wrapper.attributes('aria-label')).toBe('Resize')
  })
})
