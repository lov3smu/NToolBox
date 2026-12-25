// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { useDashboardData } from './useDashboardData'
import { createDeferred, createIpcSubscriptionTracker } from '../../../../../tests/helpers/lifecycleTracker'

const api = vi.hoisted(() => ({
  getConfig: vi.fn(),
  getPackageInfo: vi.fn(),
  onConfigChanged: vi.fn(),
  skillsList: vi.fn()
}))

vi.mock('@/ipc', () => api)

const mounted: Array<{ unmount: () => void }> = []

function mountDashboard() {
  let result: ReturnType<typeof useDashboardData>
  const wrapper = mount(
    defineComponent({
      setup() {
        result = useDashboardData()
        return () => h('div')
      }
    })
  )
  mounted.push(wrapper)
  return { result: result!, wrapper }
}

describe('useDashboardData lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.getPackageInfo.mockResolvedValue({ version: '1.0.0' })
    api.getConfig.mockResolvedValue({ app: { recent_tools_limit: 6 } })
    api.skillsList.mockResolvedValue([])
    api.onConfigChanged.mockReturnValue(vi.fn())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount()
  })

  it('does not subscribe to config changes when unmounted before initial data resolves', async () => {
    const info = createDeferred<any>()
    const config = createDeferred<any>()
    const skills = createDeferred<any>()
    api.getPackageInfo.mockReturnValue(info.promise)
    api.getConfig.mockReturnValue(config.promise)
    api.skillsList.mockReturnValue(skills.promise)

    const { wrapper } = mountDashboard()
    await flushPromises()

    wrapper.unmount()
    mounted.pop()
    info.resolve({ version: '2.0.0' })
    config.resolve({ app: { recent_tools_limit: 6 } })
    skills.resolve([])
    await flushPromises()

    expect(api.onConfigChanged).not.toHaveBeenCalled()
  })

  it('balances config subscriptions across 50 mount/unmount cycles', async () => {
    const subscriptions = createIpcSubscriptionTracker()
    api.onConfigChanged.mockImplementation(subscriptions.handler('onConfigChanged'))

    for (let cycle = 0; cycle < 50; cycle += 1) {
      const { wrapper } = mountDashboard()
      await flushPromises()
      expect(subscriptions.active('onConfigChanged')).toBe(1)

      wrapper.unmount()
      mounted.pop()
      expect(subscriptions.active('onConfigChanged')).toBe(0)
    }
    expect(subscriptions.counts('onConfigChanged')).toEqual({ subscribed: 50, unsubscribed: 50 })
  })
})
