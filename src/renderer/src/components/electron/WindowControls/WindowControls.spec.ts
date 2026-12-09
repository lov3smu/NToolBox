// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { mockWindowControlsApi } from './mock'

describe('WindowControls', () => {
  beforeEach(() => {
    vi.resetModules()
    mockWindowControlsApi()
  })

  it('emits window commands from the capability buttons', async () => {
    const { default: WindowControls } = await import('./WindowControls.vue')
    const wrapper = mount(WindowControls)
    const buttons = wrapper.findAll('button')
    expect(buttons).toHaveLength(3)
    await buttons[0].trigger('click')
    await buttons[2].trigger('click')
    expect(wrapper.emitted('minimize')).toHaveLength(1)
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})
