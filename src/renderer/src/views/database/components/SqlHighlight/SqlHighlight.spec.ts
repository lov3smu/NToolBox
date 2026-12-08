// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SqlHighlight from './SqlHighlight.vue'

describe('SqlHighlight', () => {
  it('renders highlighted SQL and falls back to the placeholder', () => {
    const wrapper = mount(SqlHighlight, { props: { code: 'select 1', placeholder: 'empty' } })
    expect(wrapper.find('code').exists()).toBe(true)
    expect(wrapper.text()).toContain('select')
    const empty = mount(SqlHighlight, { props: { placeholder: 'empty' } })
    expect(empty.text()).toContain('empty')
  })
})
