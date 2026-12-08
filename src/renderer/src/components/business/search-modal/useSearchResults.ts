import { computed, nextTick, ref } from 'vue'
import { t } from '@/i18n'
import { ACTION_GROUP_LABELS, buildSearchActions } from '@/actions/searchActions'
import { filterActions } from '@shared/actionSearch'
import { addToRecent, MENU_GROUP_ORDER } from '@shared/navTools'
import { sendResourceTo, useSplitView } from '@/composables'

const CATEGORY_ORDER = [
  'recent',
  'tool',
  'split',
  'resource',
  'message',
  'snippet',
  'notification',
  'command',
  'settings',
  'plugin'
]
const GROUP_RANK = Object.freeze({
  recent: 0,
  tool: 1,
  split: 2,
  resource: 3,
  message: 4,
  snippet: 5,
  notification: 6,
  command: 7,
  settings: 8,
  plugin: 9
})

function sortByGroup(actions) {
  const rank = (action) => {
    const base = GROUP_RANK[action.group] ?? 99
    if (action.group !== 'tool') return base * 100
    return base * 100 + Math.max(0, MENU_GROUP_ORDER.indexOf(action.menuGroup))
  }
  return [...actions].sort((a, b) => rank(a) - rank(b))
}

// 结果域：动作构建、分类标签、分组与筛选
export function useSearchResults({
  router,
  searchQuery,
  activeIndex,
  pluginCommands,
  resourceData,
  messageResults,
  recentList,
  resultsRef,
  searchInput
}) {
  const { openSplit } = useSplitView()
  const activeCategory = ref('all')

  const allActions = computed(() =>
    buildSearchActions({
      navigate: (path) => router.push(path),
      addRecent: addToRecent,
      pluginCommands: pluginCommands.value,
      sendText: (payload, path) => sendResourceTo(payload, path),
      openSplit,
      currentPath: router.currentRoute.value.path,
      templates: resourceData.value.templates,
      connections: resourceData.value.connections,
      httpHistory: resourceData.value.httpHistory,
      imageHostHistory: resourceData.value.imageHostHistory,
      clipboardEntries: resourceData.value.clipboardEntries,
      recentDocs: resourceData.value.recentDocs,
      dbSnippets: resourceData.value.dbSnippets,
      recipes: resourceData.value.recipes,
      sessions: resourceData.value.sessions,
      messages: messageResults.value,
      snippets: resourceData.value.snippets,
      notifications: resourceData.value.notifications,
      searchQuery: searchQuery.value
    })
  )

  const recentActions = computed(() => {
    const byId = new Map(allActions.value.map((action) => [action.id, action]))
    const items: any[] = []
    for (const stored of recentList.value) {
      const action = byId.get(stored.id)
      if (!action || action.group === 'tool') continue
      items.push({
        ...action,
        id: `recent:${action.id}`,
        recordId: action.id,
        group: 'recent',
        categoryLabel: (action as any).categoryLabel || ACTION_GROUP_LABELS[action.group]
      })
    }
    return items
  })

  const everything = computed(() => [...recentActions.value, ...allActions.value])

  const categoryTabs = computed(() => {
    const counts = new Map()
    for (const action of everything.value) {
      counts.set(action.group, (counts.get(action.group) || 0) + 1)
    }
    const tabs = [{ id: 'all', label: '全部', count: everything.value.length }]
    for (const id of CATEGORY_ORDER) {
      if (counts.get(id)) tabs.push({ id, label: ACTION_GROUP_LABELS[id], count: counts.get(id) })
    }
    return tabs
  })

  const matchedActions = computed(() => {
    const query = searchQuery.value.trim()
    const category = activeCategory.value
    if (category === 'all') {
      if (!query) {
        return sortByGroup(everything.value.filter((action) => action.group === 'tool' || action.group === 'recent'))
      }
      return sortByGroup(
        filterActions(
          everything.value.filter((action) => action.group !== 'recent'),
          query,
          t
        )
      )
    }
    const scoped = everything.value.filter((action) => action.group === category)
    return sortByGroup(query ? filterActions(scoped, query, t) : scoped)
  })

  const groupedActions = computed(() => {
    let index = 0
    const groups: any[] = []
    for (const action of matchedActions.value) {
      const id = action.group === 'tool' ? `tool:${action.menuGroup || ''}` : action.group
      let group = groups.find((item) => item.id === id)
      if (!group) {
        group = {
          id,
          label:
            action.group === 'tool'
              ? action.categoryLabel || ACTION_GROUP_LABELS.tool
              : ACTION_GROUP_LABELS[action.group],
          items: []
        }
        groups.push(group)
      }
      group.items.push({ action, index: index++ })
    }
    return groups
  })

  const resultsTitle = computed(() => {
    if (searchQuery.value.trim()) return t('搜索结果')
    if (activeCategory.value === 'all') return t('所有工具')
    return t(ACTION_GROUP_LABELS[activeCategory.value])
  })

  function showGroupTitle(group) {
    if (activeCategory.value === 'all') return true
    return groupedActions.value.length > 1 || group.id !== activeCategory.value
  }

  function showKindBadge(action) {
    return activeCategory.value === 'all' && action.group !== 'tool'
  }

  function setCategory(id) {
    if (activeCategory.value === id) return
    activeCategory.value = id
    activeIndex.value = 0
    nextTick(() => {
      if (resultsRef.value) resultsRef.value.scrollTop = 0
    })
    searchInput.value?.focus()
  }

  return {
    ACTION_GROUP_LABELS,
    activeCategory,
    allActions,
    recentActions,
    everything,
    categoryTabs,
    matchedActions,
    groupedActions,
    resultsTitle,
    showGroupTitle,
    showKindBadge,
    setCategory
  }
}
