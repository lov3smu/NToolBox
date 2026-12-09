// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { mockUpdateDialogApi } from './mock'

describe('UpdateDialog', () => {
  beforeEach(() => {
    vi.resetModules()
    mockUpdateDialogApi()
  })

  it('renders the update center from the shared store', async () => {
    const { pinia } = await import('@/stores')
    const { useUpdateCenterStore } = await import('@/stores/updates')
    const store = useUpdateCenterStore(pinia)
    store.visible = true
    const { default: UpdateDialog } = await import('./UpdateDialog.vue')
    const wrapper = mount(UpdateDialog, { global: { plugins: [pinia] }, attachTo: document.body })
    expect(document.body.textContent).toContain('更新中心')
    wrapper.unmount()
  })
})
