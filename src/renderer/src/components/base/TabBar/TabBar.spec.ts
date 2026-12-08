// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TabBar from './TabBar.vue'

describe('TabBar', () => {
  const tabs = [
    { key: 'a', label: 'A' },
    { key: 'b', label: 'B' }
  ]

  it('marks the active tab and emits selection', async () => {
    const wrapper = mount(TabBar, { props: { modelValue: 'a', tabs, ariaLabel: 'Views' } })
    expect(wrapper.findAll('[role="tab"]')[0].attributes('aria-selected')).toBe('true')
    await wrapper.findAll('[role="tab"]')[1].trigger('click')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['b'])
  })
})
