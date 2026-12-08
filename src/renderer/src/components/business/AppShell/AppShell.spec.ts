// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import AppShell from './AppShell.vue'

vi.mock('@/ipc', () => ({
  openSettings: vi.fn(),
  patchConfig: vi.fn(async () => true),
  platform: 'linux'
}))
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal()),
  useRoute: () => ({ path: '/chat' }),
  useRouter: () => ({ push: vi.fn() })
}))
vi.mock('@/composables', async (importOriginal) => {
  const actual = await importOriginal()
  const { ref } = await import('vue')
  return {
    ...actual,
    useConfig: () => ({
      config: ref({ app: { pinned_tools: [] }, ai: { agent: {} } }),
      loading: ref(false),
      error: ref(null),
      reload: vi.fn()
    }),
    useSidebar: () => ({ collapsed: ref(false) }),
    useChatAttention: () => ({ approvals: 0, running: false, unread: 0 }),
    usePaneResize: () => ({
      size: ref(240),
      resizing: ref(false),
      startResize: vi.fn(),
      onKeydown: vi.fn()
    }),
    draggingKind: ref(''),
    sendResourceTo: vi.fn(),
    canSendResourceTo: () => false,
    parseSendResource: () => null,
    endResourceDrag: vi.fn()
  }
})

describe('AppShell', () => {
  it('renders the navigation shell', async () => {
    window.matchMedia = vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    })) as any
    const wrapper = mount(AppShell, {
      slots: { default: '<div class="page">Page</div>' },
      global: {
        stubs: { AppTitleBar: true, SplitHandle: true, AppIcon: true },
        directives: { 'clamp-viewport': {} }
      }
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(wrapper.find('.shell-main').exists()).toBe(true)
    expect(wrapper.text()).toContain('Page')
  })
})
