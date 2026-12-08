// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PageLayout from './PageLayout.vue'

describe('PageLayout', () => {
  it('renders title and default slot', () => {
    const wrapper = mount(PageLayout, {
      props: { title: 'Title', subtitle: 'Subtitle' },
      slots: { default: '<div>Body</div>' }
    })
    expect(wrapper.text()).toContain('Title')
    expect(wrapper.text()).toContain('Subtitle')
    expect(wrapper.text()).toContain('Body')
  })
})
