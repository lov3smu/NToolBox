import { computed, onBeforeUnmount, onMounted, onUnmounted, ref, watch } from 'vue'
import { t } from '@/i18n'
import { usePaneResize } from '@/composables'
import { buildRedisDbNodes, buildRedisGroupSections, redisConnectionMatches } from './redisSidebarModel'

const SEARCH_DEBOUNCE_MS = 200
const COLLAPSED_GROUPS_STORAGE_KEY = 'redisCollapsedGroups'

function readCollapsedGroups(): string[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(COLLAPSED_GROUPS_STORAGE_KEY) || '[]')
    return Array.isArray(raw) ? raw.filter((item) => typeof item === 'string') : []
  } catch {
    return []
  }
}

export function useRedisSidebar(state, deps: any = {}) {
  const { connectionsApi, server } = deps
  const { connections, selectedName, connected, activeDb, activeTab } = state

  const {
    size: sidebarWidth,
    startResize,
    onKeydown: onResizeKeydown
  } = usePaneResize({
    key: 'redisSidebarWidth',
    initial: 240,
    min: 180,
    max: 520
  })

  const searchKeyword = ref('')
  const debouncedKeyword = ref('')
  let searchTimer = 0
  watch(searchKeyword, (value) => {
    window.clearTimeout(searchTimer)
    if (!value.trim()) {
      debouncedKeyword.value = value
      return
    }
    searchTimer = window.setTimeout(() => {
      debouncedKeyword.value = value
    }, SEARCH_DEBOUNCE_MS)
  })
  onUnmounted(() => window.clearTimeout(searchTimer))

  const filterKeyword = computed(() => debouncedKeyword.value.trim())
  const searchActive = computed(() => filterKeyword.value.length > 0)
  const visibleConnections = computed(() =>
    connections.value.filter((item) => redisConnectionMatches(item, filterKeyword.value))
  )
  const hasSearchMatches = computed(() => visibleConnections.value.length > 0)
  const searchHint = computed(() => (connections.value.length ? t('没有匹配的连接') : t('添加一个 Redis 连接开始使用')))

  // 分组视图：命名分组在前、未分组在后；搜索在组内过滤（组头随全量连接保持稳定）
  const groupSections = computed(() => buildRedisGroupSections(connections.value, filterKeyword.value))
  const showGroupHeaders = computed(() => connections.value.some((item) => String(item?.group || '').trim().length > 0))

  const collapsedGroups = ref<string[]>(readCollapsedGroups())
  watch(collapsedGroups, (value) => window.localStorage.setItem(COLLAPSED_GROUPS_STORAGE_KEY, JSON.stringify(value)), {
    deep: true
  })

  function isGroupCollapsed(group) {
    if (searchActive.value) return false
    return collapsedGroups.value.includes(String(group || '').trim())
  }

  function toggleGroup(group) {
    // 搜索时自动展开，避免命中结果被折叠态藏住
    if (searchActive.value) return
    const name = String(group || '').trim()
    collapsedGroups.value = collapsedGroups.value.includes(name)
      ? collapsedGroups.value.filter((item) => item !== name)
      : [...collapsedGroups.value, name]
  }

  const expandedNames = ref<string[]>([])

  function isExpanded(name) {
    return searchActive.value || expandedNames.value.includes(name)
  }

  function toggleExpand(connection) {
    const name = connection?.name
    if (!name) return
    expandedNames.value = expandedNames.value.includes(name)
      ? expandedNames.value.filter((item) => item !== name)
      : [...expandedNames.value, name]
  }

  const dbNodes = computed(() =>
    buildRedisDbNodes({
      connected: connected.value,
      activeDb: activeDb.value,
      sections: server?.sections?.value
    })
  )

  watch(connected, (value) => {
    const name = selectedName.value
    if (value && name && !expandedNames.value.includes(name)) expandedNames.value = [...expandedNames.value, name]
  })

  const contextMenu = ref<any>({ show: false, x: 0, y: 0, type: '', target: null })

  function showContextMenu(event, type, target = null) {
    contextMenu.value = {
      show: true,
      x: event?.clientX ?? 0,
      y: event?.clientY ?? 0,
      type,
      target: target ? { ...target } : null
    }
  }

  function hideContextMenu() {
    contextMenu.value = { ...contextMenu.value, show: false }
  }

  function onWindowPointerDown() {
    if (contextMenu.value.show) hideContextMenu()
  }

  function onWindowKeydown(event) {
    if (event.key === 'Escape' && contextMenu.value.show) hideContextMenu()
  }

  onMounted(() => {
    window.addEventListener('click', onWindowPointerDown)
    window.addEventListener('keydown', onWindowKeydown)
  })

  onBeforeUnmount(() => {
    window.removeEventListener('click', onWindowPointerDown)
    window.removeEventListener('keydown', onWindowKeydown)
  })

  function openConnection(connection) {
    selectedName.value = connection.name
  }

  async function toggleConnection(connection) {
    if (!connection) return
    openConnection(connection)
    if (connection.active) await connectionsApi.disconnect(connection)
    else await connectionsApi.connectToConnection(connection)
  }

  const pendingDelete = ref<any>(null)

  function askDelete(connection) {
    pendingDelete.value = connection
  }

  async function confirmDelete() {
    const target = pendingDelete.value
    pendingDelete.value = null
    if (target) await connectionsApi.deleteConnection(target)
  }

  const moveGroups = computed(() => {
    const names = [
      ...new Set(connections.value.map((item) => String(item?.group || '').trim()).filter(Boolean))
    ] as string[]
    return names.sort((a, b) => a.localeCompare(b))
  })

  function moveTargets(connection) {
    const current = String(connection?.group || '').trim()
    return moveGroups.value.filter((group) => group !== current)
  }

  function canMoveToUngrouped(connection) {
    return String(connection?.group || '').trim().length > 0
  }

  async function moveConnectionToGroup(connection, group) {
    return connectionsApi.moveConnectionToGroup(connection, group)
  }

  const groupDialog = ref<any>({ show: false, mode: 'rename', group: '', connection: null, name: '', error: '' })
  const groupDialogTitle = computed(() => (groupDialog.value.mode === 'rename' ? t('重命名分组') : t('新建分组')))

  function openGroupRename(group) {
    const name = String(group || '').trim()
    if (!name) return
    groupDialog.value = { show: true, mode: 'rename', group: name, connection: null, name, error: '' }
  }

  function openGroupMoveNew(connection) {
    if (!connection) return
    groupDialog.value = { show: true, mode: 'move', group: '', connection, name: '', error: '' }
  }

  function closeGroupDialog() {
    groupDialog.value = { ...groupDialog.value, show: false }
  }

  async function confirmGroupDialog() {
    const dialog = groupDialog.value
    const name = String(dialog.name || '').trim()
    if (!name) {
      groupDialog.value = { ...dialog, error: t('分组名称不能为空') }
      return
    }
    if (dialog.mode === 'rename') {
      if (name === dialog.group) {
        closeGroupDialog()
        return
      }
      const ok = await connectionsApi.renameGroup(dialog.group, name)
      if (!ok) return
      if (collapsedGroups.value.includes(dialog.group)) {
        collapsedGroups.value = collapsedGroups.value.map((item) => (item === dialog.group ? name : item))
      }
    } else {
      const ok = await connectionsApi.moveConnectionToGroup(dialog.connection, name)
      if (!ok) return
    }
    closeGroupDialog()
  }

  const pendingGroupDelete = ref('')

  function askDeleteGroup(group) {
    const name = String(group || '').trim()
    if (name) pendingGroupDelete.value = name
  }

  async function confirmDeleteGroup() {
    const name = pendingGroupDelete.value
    pendingGroupDelete.value = ''
    if (!name) return
    const ok = await connectionsApi.clearGroup(name)
    if (ok) collapsedGroups.value = collapsedGroups.value.filter((item) => item !== name)
  }

  async function handleCloseAll() {
    await connectionsApi.closeAll()
  }

  async function refreshSidebar() {
    await connectionsApi.loadConnections()
    if (connected.value) await server?.refresh?.({ silent: true })
  }

  async function selectDb(db) {
    await connectionsApi.applyDb(db)
  }

  async function openDb(db) {
    activeTab.value = 'browser'
    await selectDb(db)
  }

  return {
    sidebarWidth,
    startResize,
    onResizeKeydown,
    searchKeyword,
    filterKeyword,
    searchActive,
    visibleConnections,
    hasSearchMatches,
    searchHint,
    groupSections,
    showGroupHeaders,
    isGroupCollapsed,
    toggleGroup,
    expandedNames,
    isExpanded,
    toggleExpand,
    dbNodes,
    contextMenu,
    showContextMenu,
    hideContextMenu,
    openConnection,
    toggleConnection,
    pendingDelete,
    askDelete,
    confirmDelete,
    moveGroups,
    moveTargets,
    canMoveToUngrouped,
    moveConnectionToGroup,
    groupDialog,
    groupDialogTitle,
    openGroupRename,
    openGroupMoveNew,
    closeGroupDialog,
    confirmGroupDialog,
    pendingGroupDelete,
    askDeleteGroup,
    confirmDeleteGroup,
    handleCloseAll,
    refreshSidebar,
    selectDb,
    openDb
  }
}
