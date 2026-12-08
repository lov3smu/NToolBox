// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import SplitPane from './SplitPane.vue'

vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal()),
  useRouter: () => ({ resolve: () => ({ matched: [] }) })
}))

describe('SplitPane', () => {
  it('shows the unsupported state for a path without a view', () => {
    const wrapper = mount(SplitPane, { props: { path: '/market' } })
    expect(wrapper.text()).toContain('分屏')
  })
})
