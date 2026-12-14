import { computed, onBeforeUnmount, ref } from 'vue'
import { t } from '@/i18n'
import { openExternal, workspaceOpen as openWorkspacePath } from '@/ipc'
import { collectToolRuns, collectArtifacts, collectWebPages, collectSubagents, collectSources } from '../chatWorkspace'

const CONTEXT_STATE_KEY = 'chat_context_state'

// 上下文面板：折叠状态、宽度拖拽、工作区维度的工具/产出/来源汇总
export function useChatContextPanel({ currentSession, sessions, contextPanelOpen, persistViewState, showError }) {
  const contextPanelState = ref<Record<string, any>>({})
  const storedContextWidth = Number(localStorage.getItem('chatContextWidth'))
  const contextPanelWidth = ref(
    Number.isFinite(storedContextWidth) && storedContextWidth >= 240 ? storedContextWidth : 280
  )
  const isResizingContext = ref(false)

  const sessionToolRuns = computed(() => (currentSession.value ? collectToolRuns([currentSession.value]) : []))
  const activeWorkspace = computed(() => currentSession.value?.workspace || '')
  const activeWorkspaceKey = computed(() => activeWorkspace.value || '__none__')
  const workspaceSessions = computed(() =>
    sessions.value.filter((session) => (session.workspace || '') === activeWorkspace.value)
  )
  const workspaceToolRuns = computed(() => collectToolRuns(workspaceSessions.value))
  const workspaceSubagents = computed(() => collectSubagents(workspaceToolRuns.value))
  const workspaceArtifacts = computed(() => collectArtifacts(workspaceToolRuns.value, activeWorkspace.value))
  const workspaceWebPages = computed(() => collectWebPages(workspaceToolRuns.value))
  const workspaceSources = computed(() =>
    collectSources(workspaceWebPages.value, workspaceArtifacts.value, workspaceSessions.value)
  )
  const expandedSections = computed(() => contextPanelState.value[activeWorkspaceKey.value]?.expanded || {})
  const collapsedSections = computed(() => contextPanelState.value[activeWorkspaceKey.value]?.collapsed || {})

  function sourceTypeLabel(type) {
    if (type === 'web') return t('网页')
    if (type === 'file') return t('文件')
    if (type === 'attachment') return t('附件')
    return t('来源')
  }

  function visibleItems(list, key, limit) {
    return expandedSections.value[key] ? list : list.slice(0, limit)
  }

  function isSectionCollapsed(key) {
    return collapsedSections.value[key] === true
  }

  function setContextState(patch) {
    const key = activeWorkspaceKey.value
    contextPanelState.value = {
      ...contextPanelState.value,
      [key]: { ...(contextPanelState.value[key] || {}), ...patch }
    }
    persistContextState()
  }

  function toggleSection(key) {
    const expanded = { ...expandedSections.value }
    expanded[key] = !expanded[key]
    setContextState({ expanded })
  }

  function toggleSectionCollapsed(key) {
    const collapsed = { ...collapsedSections.value }
    collapsed[key] = !collapsed[key]
    setContextState({ collapsed })
  }

  function loadContextState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(CONTEXT_STATE_KEY))
      contextPanelState.value = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
    } catch {
      contextPanelState.value = {}
    }
  }

  function persistContextState() {
    try {
      localStorage.setItem(CONTEXT_STATE_KEY, JSON.stringify(contextPanelState.value))
    } catch {
      // 本地存储不可用时仅保留当前会话内的状态
    }
  }

  function forgetWorkspaceContext(path) {
    if (!contextPanelState.value[path]) return
    const nextState = { ...contextPanelState.value }
    delete nextState[path]
    contextPanelState.value = nextState
    persistContextState()
  }

  function toggleContextPanel() {
    contextPanelOpen.value = !contextPanelOpen.value
    persistViewState()
  }

  function formatDateTime(timestamp) {
    if (!timestamp) return '--'
    const date = new Date(timestamp)
    if (Number.isNaN(date.getTime())) return '--'
    const pad = (value) => String(value).padStart(2, '0')
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
      date.getMinutes()
    )}`
  }

  let stopContextResize = null

  function startContextResize(event) {
    if (event.button !== 0) return
    event.preventDefault()
    stopContextResize?.()
    isResizingContext.value = true
    document.body.style.cursor = 'ew-resize'
    document.body.style.userSelect = 'none'

    const layout = document.querySelector('.chat-layout')
    const railWidth = document.querySelector('.chat-rail')?.getBoundingClientRect().width || 0
    const handleMove = (moveEvent) => {
      if (!layout) return
      const rect = layout.getBoundingClientRect()
      // 对话主区至少保留 560px（扣除会话侧栏宽度）
      const maxWidth = Math.min(480, Math.max(260, rect.width - railWidth - 560))
      const next = Math.min(Math.max(rect.right - moveEvent.clientX, 260), maxWidth)
      contextPanelWidth.value = Math.round(next)
    }
    const handleEnd = () => {
      stopContextResize = null
      isResizingContext.value = false
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      localStorage.setItem('chatContextWidth', String(contextPanelWidth.value))
      document.removeEventListener('mousemove', handleMove)
      document.removeEventListener('mouseup', handleEnd)
    }

    stopContextResize = handleEnd
    document.addEventListener('mousemove', handleMove)
    document.addEventListener('mouseup', handleEnd)
  }

  onBeforeUnmount(() => {
    stopContextResize?.()
  })

  async function openSource(item) {
    if (!item?.target) return
    if (item.type === 'web') {
      const opened = await openExternal(item.target)
      if (!opened) showError(t('无法打开链接'))
      return
    }
    const workspace = currentSession.value?.workspace || ''
    if (!workspace || item.type !== 'file') return
    const result = await openWorkspacePath(workspace, item.target)
    if (result && result.success === false) showError(result.error || t('无法打开文件'))
  }

  return {
    contextPanelState,
    contextPanelWidth,
    isResizingContext,
    sessionToolRuns,
    activeWorkspace,
    activeWorkspaceKey,
    workspaceSessions,
    workspaceToolRuns,
    workspaceSubagents,
    workspaceArtifacts,
    workspaceWebPages,
    workspaceSources,
    expandedSections,
    collapsedSections,
    sourceTypeLabel,
    visibleItems,
    isSectionCollapsed,
    setContextState,
    toggleSection,
    toggleSectionCollapsed,
    loadContextState,
    persistContextState,
    forgetWorkspaceContext,
    toggleContextPanel,
    formatDateTime,
    startContextResize,
    openSource
  }
}
