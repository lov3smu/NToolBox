import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

vi.mock('@/i18n', () => ({ t: (key) => key }))
vi.mock('@/composables', () => ({
  sendResourceTo: vi.fn(),
  useSplitView: () => ({ openSplit: vi.fn() })
}))
vi.mock('@/actions/searchActions', () => ({
  ACTION_GROUP_LABELS: { tool: '工具', resource: '资源', recent: '最近动作' },
  buildSearchActions: () => [
    { id: 'tool:a', group: 'tool', menuGroup: 'core', title: 'Tool A' },
    { id: 'tool:b', group: 'tool', menuGroup: 'core', title: 'Tool B' },
    { id: 'resource:r', group: 'resource', title: 'Resource' }
  ]
}))

const { useSearchResults } = await import('./useSearchResults')

describe('search result categories', () => {
  it('counts only tools and recent actions for the initial all tab', () => {
    const result = useSearchResults({
      router: { push: vi.fn(), currentRoute: { value: { path: '/chat' } } },
      searchQuery: ref(''),
      activeIndex: ref(0),
      pluginCommands: ref([]),
      resourceData: ref({}),
      messageResults: ref([]),
      outputResults: ref([]),
      recentList: ref([]),
      resultsRef: ref(null),
      searchInput: ref(null)
    })
    expect(result.categoryTabs.value.find((tab) => tab.id === 'all')?.count).toBe(2)
    expect(result.matchedActions.value.map((action) => action.id)).toEqual(['tool:a', 'tool:b'])
  })
})
