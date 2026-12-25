// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import SearchModal from './SearchModal.vue'

const mocks = vi.hoisted(() => ({
  pending: { value: null },
  confirmPending: vi.fn(),
  cancelPending: vi.fn()
}))

vi.mock('./useSearchModal', async () => {
  const { ref } = await import('vue')
  const noop = vi.fn()
  const pendingAction = ref(null)
  mocks.pending = pendingAction
  return {
    useSearchModal: () => ({
      ACTION_GROUP_LABELS: {},
      QUICK_KIND_LABELS: {},
      searchQuery: ref(''),
      searchInput: ref(null),
      modalRef: ref(null),
      resultsRef: ref(null),
      activeIndex: ref(0),
      pendingAction,
      quickCopied: ref(false),
      quickFinding: ref(null),
      quickDetails: [],
      quickPreview: '',
      quickTargetName: '',
      messageSearching: false,
      recentTools: [],
      activeCategory: ref('all'),
      categoryTabs: [],
      groupedActions: [],
      matchedActions: [],
      resultsTitle: '',
      close: noop,
      onInput: noop,
      onPaste: noop,
      dismissQuick: noop,
      openQuickTarget: noop,
      copyQuick: noop,
      selectTool: noop,
      setCategory: noop,
      showGroupTitle: () => false,
      showKindBadge: () => false,
      navigateDown: noop,
      navigateUp: noop,
      selectCurrent: noop,
      selectEntry: noop,
      confirmPending: mocks.confirmPending,
      cancelPending: mocks.cancelPending,
      onOverlayKeydown: noop
    })
  }
})

describe('SearchModal', () => {
  it('renders the search dialog shell', () => {
    const wrapper = mount(SearchModal, { props: { visible: true }, attachTo: document.body })
    expect(document.body.querySelector('[role="dialog"]')).toBeTruthy()
    expect(document.body.querySelector('[aria-label="全局搜索"]')).toBeTruthy()
    wrapper.unmount()
  })

  it('shows a preview card for risky actions and confirms or cancels them', async () => {
    mocks.confirmPending.mockClear()
    mocks.cancelPending.mockClear()
    const wrapper = mount(SearchModal, { props: { visible: true }, attachTo: document.body })
    mocks.pending.value = {
      id: 'smart:command:theme-dark',
      title: '切换到暗黑主题',
      subtitle: '主题',
      risk: 'write',
      confirmHint: '将立即切换外观主题并保存到配置'
    }
    await nextTick()
    const card = document.body.querySelector('.confirm-card')
    expect(card).toBeTruthy()
    expect(card?.querySelector('.confirm-title')?.textContent).toContain('切换到暗黑主题')
    expect(card?.querySelector('.confirm-risk')?.textContent).toContain('写入')
    expect(card?.querySelector('.confirm-hint')?.textContent).toContain('将立即切换外观主题并保存到配置')
    const buttons = card?.querySelectorAll('button') || []
    expect(buttons.length).toBe(2)
    buttons[1].click()
    expect(mocks.confirmPending).toHaveBeenCalledTimes(1)
    buttons[0].click()
    expect(mocks.cancelPending).toHaveBeenCalledTimes(1)
    mocks.pending.value = null
    wrapper.unmount()
  })
})
