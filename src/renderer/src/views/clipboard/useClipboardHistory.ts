import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { t } from '@/i18n'
import { clipboardHistory, onClipboardChanged } from '@/ipc'
import { formatRelativeTime } from '@/utils/format'

// 渲染窗口步长：与默认保留条数对齐，只限制 DOM 节点数，不裁剪数据与全选范围
export const CLIPBOARD_RENDER_BATCH = 120

// 历史列表：加载/筛选/搜索/多选与相对时间刷新；页面搜索同时过滤片段（搜索框只有一个）
export function useClipboardHistory({ snippets, initSnippets }) {
  const entries = ref<any[]>([])
  const paused = ref(false)
  const loading = ref(true)
  const query = ref('')
  const filter = ref('all')
  const selecting = ref(false)
  const selectedIds = ref<any[]>([])
  const now = ref(Date.now())
  const renderLimit = ref(CLIPBOARD_RENDER_BATCH)

  const filters = [
    {
      id: 'all',
      get label() {
        return t('全部')
      }
    },
    {
      id: 'text',
      get label() {
        return t('文本')
      }
    },
    {
      id: 'image',
      get label() {
        return t('图片')
      }
    },
    {
      id: 'pinned',
      get label() {
        return t('置顶')
      }
    }
  ]

  const visibleSnippets = computed(() => {
    const keyword = query.value.trim().toLowerCase()
    if (!keyword) return snippets.value
    return snippets.value.filter(
      (snippet) => snippet.name.toLowerCase().includes(keyword) || snippet.text.toLowerCase().includes(keyword)
    )
  })

  const visibleEntries = computed(() => {
    const keyword = query.value.trim().toLowerCase()
    return entries.value
      .filter((entry) => {
        if (filter.value === 'text' && entry.type !== 'text') return false
        if (filter.value === 'image' && entry.type !== 'image') return false
        if (filter.value === 'pinned' && !entry.pinned) return false
        if (!keyword) return true
        return entry.type === 'text' && entry.text.toLowerCase().includes(keyword)
      })
      .slice()
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt)
  })

  // 选中集合用 Set 做成员判断，避免长历史下“全选/已选统计”退化为 O(条目数 × 已选数)
  const selectedIdSet = computed(() => new Set(selectedIds.value))
  const selectedPinnedIds = computed(() => {
    const selected = selectedIdSet.value
    return entries.value.filter((entry) => entry.pinned && selected.has(entry.id)).map((entry) => entry.id)
  })
  const selectedUnpinnedIds = computed(() => {
    const selected = selectedIdSet.value
    return entries.value.filter((entry) => !entry.pinned && selected.has(entry.id)).map((entry) => entry.id)
  })
  const allVisibleSelected = computed(() => {
    const selected = selectedIdSet.value
    return visibleEntries.value.length > 0 && visibleEntries.value.every((entry) => selected.has(entry.id))
  })
  const renderedEntries = computed(() => visibleEntries.value.slice(0, renderLimit.value))
  const remainingEntriesCount = computed(() => Math.max(visibleEntries.value.length - renderedEntries.value.length, 0))
  const hasMoreEntries = computed(() => remainingEntriesCount.value > 0)

  // 搜索/切换筛选后回到初始窗口，避免沿用旧窗口展示过多节点
  watch([query, filter], () => {
    renderLimit.value = CLIPBOARD_RENDER_BATCH
  })

  const emptyTitle = computed(() => {
    if (!entries.value.length) return paused.value ? t('剪贴板记录已暂停') : t('暂无剪贴板记录')
    return t('没有匹配的记录')
  })

  const emptyHint = computed(() => {
    if (!entries.value.length) {
      return paused.value
        ? t('恢复记录后复制任意文本或图片即可出现在这里。')
        : t('复制文本或图片后，记录会自动出现在这里。')
    }
    return t('试试更换搜索关键词或切换筛选条件。')
  })

  function applyState(state) {
    if (!state || !Array.isArray(state.entries)) return
    entries.value = state.entries
    paused.value = state.paused === true
    const ids = new Set(entries.value.map((entry) => entry.id))
    selectedIds.value = selectedIds.value.filter((id) => ids.has(id))
    if (!entries.value.length) selecting.value = false
  }

  function countFor(id) {
    if (id === 'text') return entries.value.filter((entry) => entry.type === 'text').length
    if (id === 'image') return entries.value.filter((entry) => entry.type === 'image').length
    if (id === 'pinned') return entries.value.filter((entry) => entry.pinned).length
    return entries.value.length
  }

  function previewText(text) {
    if (!text) return ''
    return text.length > 600 ? `${text.slice(0, 600)}…` : text
  }

  function relativeTime(timestamp) {
    void now.value
    return formatRelativeTime(timestamp)
  }

  async function refreshHistory() {
    applyState(await clipboardHistory())
  }

  function toggleSelecting() {
    selecting.value = !selecting.value
    if (!selecting.value) selectedIds.value = []
  }

  function toggleEntrySelection(id) {
    selectedIds.value = selectedIds.value.includes(id)
      ? selectedIds.value.filter((item) => item !== id)
      : [...selectedIds.value, id]
  }

  function toggleSelectAll(value) {
    const visibleIds = visibleEntries.value.map((entry) => entry.id)
    if (value) {
      selectedIds.value = [...new Set([...selectedIds.value, ...visibleIds])]
      return
    }
    const visibleSet = new Set(visibleIds)
    selectedIds.value = selectedIds.value.filter((id) => !visibleSet.has(id))
  }

  // 只扩大渲染窗口；已选集合、筛选结果与全量数据保持不变
  function showMoreEntries() {
    if (!hasMoreEntries.value) return
    renderLimit.value = Math.min(renderLimit.value + CLIPBOARD_RENDER_BATCH, visibleEntries.value.length)
  }

  let removeClipboardListener = null
  let clockTimer = null
  let disposed = false

  function dispose() {
    removeClipboardListener?.()
    removeClipboardListener = null
    if (clockTimer !== null) {
      clearInterval(clockTimer)
      clockTimer = null
    }
  }

  onMounted(async () => {
    try {
      await initSnippets()
      if (disposed) return
      const history = await clipboardHistory()
      if (disposed) return
      applyState(history)
    } finally {
      if (!disposed) loading.value = false
    }
    if (disposed) return
    removeClipboardListener = onClipboardChanged(applyState)
    clockTimer = setInterval(() => {
      now.value = Date.now()
    }, 30000)
  })

  onUnmounted(() => {
    disposed = true
    dispose()
  })

  return {
    entries,
    paused,
    loading,
    query,
    filter,
    filters,
    visibleEntries,
    renderedEntries,
    hasMoreEntries,
    remainingEntriesCount,
    showMoreEntries,
    visibleSnippets,
    selecting,
    selectedIds,
    selectedIdSet,
    selectedPinnedIds,
    selectedUnpinnedIds,
    allVisibleSelected,
    emptyTitle,
    emptyHint,
    countFor,
    previewText,
    relativeTime,
    refreshHistory,
    toggleSelecting,
    toggleEntrySelection,
    toggleSelectAll
  }
}
