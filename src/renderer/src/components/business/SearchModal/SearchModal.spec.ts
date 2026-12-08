// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import SearchModal from './SearchModal.vue'

vi.mock('./useSearchModal', async () => {
  const { ref } = await import('vue')
  const noop = vi.fn()
  return {
    useSearchModal: () => ({
      ACTION_GROUP_LABELS: {},
      QUICK_KIND_LABELS: {},
      searchQuery: ref(''),
      searchInput: ref(null),
      modalRef: ref(null),
      resultsRef: ref(null),
      activeIndex: ref(0),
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
})
