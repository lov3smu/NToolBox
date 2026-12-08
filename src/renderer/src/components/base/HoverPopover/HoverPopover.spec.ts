// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import HoverPopover from './HoverPopover.vue'

describe('HoverPopover', () => {
  it('renders the default slot and inline class', () => {
    const wrapper = mount(HoverPopover, { props: { inline: true }, slots: { default: 'Anchor' } })
    expect(wrapper.text()).toContain('Anchor')
    expect(wrapper.classes().some((name) => name.includes('isInline'))).toBe(true)
  })
})
