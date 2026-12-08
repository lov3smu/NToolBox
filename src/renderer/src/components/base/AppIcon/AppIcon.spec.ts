// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AppIcon from './AppIcon.vue'

describe('AppIcon', () => {
  it('renders the requested icon at the requested size', () => {
    const wrapper = mount(AppIcon, { props: { name: 'close', size: 20, strokeWidth: 2.4 } })
    const svg = wrapper.find('svg')
    expect(svg.attributes('width')).toBe('20')
    expect(svg.attributes('height')).toBe('20')
    expect(svg.attributes('stroke-width')).toBe('2.4')
    expect(svg.html()).toContain('path')
  })
})
