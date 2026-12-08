// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { mockNotificationCenterApi } from './mock'

vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))

describe('NotificationCenter', () => {
  beforeEach(() => {
    vi.resetModules()
    mockNotificationCenterApi()
  })

  it('loads unread notifications through the preload API', async () => {
    const { default: NotificationCenter } = await import('./NotificationCenter.vue')
    const wrapper = mount(NotificationCenter)
    await wrapper.find('button').trigger('click')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(wrapper.text()).toContain('Build done')
  })
})
