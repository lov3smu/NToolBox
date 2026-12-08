// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import OnboardingDialog from './OnboardingDialog.vue'

vi.mock('@/ipc', () => ({
  getConfig: vi.fn(async () => ({ ai: { provider: 'bailian' } })),
  patchConfig: vi.fn(async () => true),
  aiDetectLocalModels: vi.fn(async () => []),
  platform: 'linux'
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))

describe('OnboardingDialog', () => {
  it('renders and emits close from the skip action', async () => {
    const wrapper = mount(OnboardingDialog, { props: { visible: true }, attachTo: document.body })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(document.body.textContent).toContain('NToolBox')
    const close = document.body.querySelector('button[aria-label="跳过引导"]')
    close?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })
})
