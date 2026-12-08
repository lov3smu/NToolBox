import { computed, ref, watch } from 'vue'
import { t } from '@/i18n'
import {
  memoryClearProject,
  selectDirectory,
  workspaceBranches as fetchWorkspaceBranches,
  workspaceCheckoutBranch as checkoutWorkspaceBranch,
  workspaceCreateBranch as createWorkspaceBranch,
  workspaceInfo as fetchWorkspaceInfo,
  workspaceOpen as openWorkspacePath
} from '@/ipc'
import { WORKSPACE_ICONS } from '@/utils/workspaceIcons'

const WORKSPACE_META_KEY = 'chat_workspace_meta'
const DEFAULT_WORKSPACE_ICON = 'folder'
const WORKSPACE_COLORS = [
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
  '#f43f5e',
  '#f59e0b',
  '#10b981',
  '#06b6d4',
  '#64748b',
  '#ef4444',
  '#f97316',
  '#eab308',
  '#84cc16',
  '#14b8a6',
  '#0ea5e9',
  '#6366f1',
  '#a855f7'
]

// 工作区元信息（本地持久化）、工作区菜单与新增/编辑/删除对话框、当前会话工作区绑定
export function useChatWorkspace({
  sessions,
  currentSession,
  currentSessionId,
  saveSessions,
  createNewChat,
  selectSession,
  viewState,
  persistViewState,
  applyDraft,
  showArchived,
  collapsedGroups,
  getFilteredSessions,
  forgetWorkspaceContext,
  showSuccess,
  showError
}) {
  const workspaceMeta = ref<Record<string, any>>({})
  const workspaceMenu = ref(null)
  const workspaceDeleteTarget = ref(null)
  const workspaceEditPath = ref('')
  const workspaceDialogOpen = ref(false)
  const workspaceForm = ref({
    path: '',
    name: '',
    description: '',
    icon: DEFAULT_WORKSPACE_ICON,
    color: WORKSPACE_COLORS[0]
  })
  const workspaceFormError = ref('')
  const workspaceInfo = ref(null)
  const workspaceInfoLoading = ref(false)
  const branchDialogOpen = ref(false)
  const branchDialogLoading = ref(false)
  const branchDialogWorkspace = ref('')
  const branchDialogBranches = ref([])
  const branchDialogCurrent = ref('')
  const branchDialogDirty = ref(false)
  const branchDialogChanges = ref(0)
  const branchDialogError = ref('')
  const branchDialogSwitching = ref('')
  const branchDialogQuery = ref('')
  const branchDialogCreating = ref(false)
  const branchDialogNewBranchOpen = ref(false)
  const branchDialogNewBranchName = ref('')
  const branchPopoverStyle = ref({})
  const branchDialogFiltered = computed(() => {
    const query = branchDialogQuery.value.trim().toLowerCase()
    return query
      ? branchDialogBranches.value.filter((branch) => branch.name.toLowerCase().includes(query))
      : branchDialogBranches.value
  })
  let workspaceRequest = 0

  const workspaceMenuMeta = computed(() =>
    workspaceMenu.value ? workspaceMeta.value[workspaceMenu.value.path] || null : null
  )

  function workspaceName(value) {
    if (!value || typeof value !== 'string') return ''
    const parts = value.split(/[\\/]+/).filter(Boolean)
    return parts[parts.length - 1] || value
  }

  function workspaceMetaOf(value) {
    if (!value || typeof value !== 'string') return null
    return workspaceMeta.value[value] || null
  }

  function workspaceLabel(value) {
    return workspaceMetaOf(value)?.name || workspaceName(value)
  }

  function workspaceIconId(value) {
    return workspaceMetaOf(value)?.icon || DEFAULT_WORKSPACE_ICON
  }

  function workspaceIconPath(value) {
    return WORKSPACE_ICONS.find((item) => item.id === workspaceIconId(value))?.d || ''
  }

  function workspaceIconColor(value) {
    return workspaceMetaOf(value)?.color || ''
  }

  function workspaceDescription(value) {
    return workspaceMetaOf(value)?.description || ''
  }

  async function refreshWorkspaceInfo() {
    const workspace = currentSession.value?.workspace || ''
    const token = ++workspaceRequest
    if (!workspace) {
      workspaceInfo.value = null
      workspaceInfoLoading.value = false
      return
    }
    workspaceInfoLoading.value = true
    const info = await fetchWorkspaceInfo(workspace)
    if (token !== workspaceRequest) return
    workspaceInfoLoading.value = false
    workspaceInfo.value = info?.success
      ? info
      : {
          success: false,
          path: workspace,
          name: workspaceName(workspace),
          error: info?.error || t('无法读取工作区信息')
        }
  }

  async function openBranchDialog(event?) {
    const trigger = event?.currentTarget?.getBoundingClientRect?.()
    if (trigger) {
      const width = 300
      const margin = 8
      const left = Math.min(Math.max(margin, trigger.left), window.innerWidth - width - margin)
      const estimatedHeight = 360
      const below = trigger.bottom + 8
      const top =
        below + estimatedHeight > window.innerHeight - margin && trigger.top > estimatedHeight
          ? Math.max(margin, trigger.top - estimatedHeight - 8)
          : below
      branchPopoverStyle.value = {
        top: `${Math.round(top)}px`,
        left: `${Math.round(left)}px`,
        width: `${width}px`
      }
    }
    const workspace = currentSession.value?.workspace || ''
    if (!workspace) return
    branchDialogWorkspace.value = workspace
    branchDialogOpen.value = true
    branchDialogError.value = ''
    branchDialogQuery.value = ''
    branchDialogNewBranchOpen.value = false
    branchDialogNewBranchName.value = ''
    await loadBranches()
  }

  async function loadBranches() {
    const workspace = branchDialogWorkspace.value
    if (!workspace) return
    branchDialogLoading.value = true
    branchDialogError.value = ''
    const result = await fetchWorkspaceBranches(workspace)
    branchDialogLoading.value = false
    if (!result?.success) {
      branchDialogBranches.value = []
      branchDialogError.value = result?.error || t('无法读取 Git 分支')
      return
    }
    branchDialogBranches.value = Array.isArray(result.branches) ? result.branches : []
    branchDialogCurrent.value = result.current || ''
    branchDialogDirty.value = Boolean(result.dirty)
    branchDialogChanges.value = Number(result.changes) || 0
  }

  function closeBranchDialog() {
    branchDialogOpen.value = false
    branchDialogError.value = ''
    branchDialogSwitching.value = ''
    branchDialogQuery.value = ''
    branchDialogNewBranchOpen.value = false
    branchDialogNewBranchName.value = ''
  }

  async function switchBranch(branch) {
    if (!branch || branch === branchDialogCurrent.value) return
    if (branchDialogDirty.value || workspaceInfo.value?.changes) {
      branchDialogError.value = t('工作区存在未提交改动，无法切换分支。请先提交或暂存后再试。')
      return
    }
    branchDialogSwitching.value = branch
    branchDialogError.value = ''
    const result = await checkoutWorkspaceBranch(branchDialogWorkspace.value, branch)
    branchDialogSwitching.value = ''
    if (!result?.success) {
      branchDialogError.value = result?.error || t('切换分支失败')
      if (result?.code === 'dirty') branchDialogDirty.value = true
      return
    }
    await refreshWorkspaceInfo()
    branchDialogOpen.value = false
    showSuccess(t('已切换到分支 {branch}', { branch }))
  }

  async function createBranch() {
    const branch = branchDialogNewBranchName.value.trim()
    if (!branch) {
      branchDialogError.value = t('请输入分支名称')
      return
    }
    if (branchDialogDirty.value || workspaceInfo.value?.changes) {
      branchDialogError.value = t('工作区存在未提交改动，无法切换分支。请先提交或暂存后再试。')
      return
    }
    branchDialogCreating.value = true
    branchDialogError.value = ''
    const result = await createWorkspaceBranch(branchDialogWorkspace.value, branch)
    branchDialogCreating.value = false
    if (!result?.success) {
      branchDialogError.value = result?.error || t('新建分支失败')
      return
    }
    await refreshWorkspaceInfo()
    branchDialogOpen.value = false
    showSuccess(t('已创建并切换到分支 {branch}', { branch }))
  }

  function loadWorkspaceMeta() {
    try {
      const parsed = JSON.parse(localStorage.getItem(WORKSPACE_META_KEY))
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return
      const next: any = {}
      for (const [path, meta] of Object.entries(parsed as Record<string, any>)) {
        if (typeof path !== 'string' || !path || !meta || typeof meta !== 'object') continue
        next[path] = {
          name: typeof meta.name === 'string' && meta.name.trim() ? meta.name.trim() : workspaceName(path),
          description: typeof meta.description === 'string' ? meta.description : '',
          icon: WORKSPACE_ICONS.some((item) => item.id === meta.icon) ? meta.icon : DEFAULT_WORKSPACE_ICON,
          color:
            typeof meta.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(meta.color) ? meta.color : WORKSPACE_COLORS[0],
          createdAt: Number(meta.createdAt) || 0,
          pinned: meta.pinned === true,
          archived: meta.archived === true
        }
      }
      workspaceMeta.value = next
    } catch {
      workspaceMeta.value = {}
    }
  }

  function persistWorkspaceMeta() {
    try {
      localStorage.setItem(WORKSPACE_META_KEY, JSON.stringify(workspaceMeta.value))
    } catch {
      showError(t('工作区信息保存失败'))
    }
  }

  async function pickWorkspace() {
    if (currentSession.value?.workspace) return
    if (!currentSessionId.value) createNewChat()
    const directory = await selectDirectory()
    if (!directory) return
    const session = currentSession.value
    if (!session || session.workspace) return
    session.workspace = directory
    session.updatedAt = Date.now()
    saveSessions(session.id)
    persistViewState()
    await refreshWorkspaceInfo()
    showSuccess(t('已绑定工作区 {name}', { name: workspaceLabel(directory) }))
  }

  function openWorkspaceDialog() {
    workspaceEditPath.value = ''
    workspaceForm.value = {
      path: '',
      name: '',
      description: '',
      icon: DEFAULT_WORKSPACE_ICON,
      color: WORKSPACE_COLORS[0]
    }
    workspaceFormError.value = ''
    workspaceDialogOpen.value = true
  }

  function closeWorkspaceDialog() {
    workspaceEditPath.value = ''
    workspaceDialogOpen.value = false
  }

  function closeWorkspaceMenu() {
    workspaceMenu.value = null
  }

  function toggleWorkspaceMenu(path, event) {
    event.stopPropagation()
    if (workspaceMenu.value?.path === path) {
      workspaceMenu.value = null
      return
    }
    const rect = event.currentTarget.getBoundingClientRect()
    const menuWidth = 190
    const menuHeight = 190
    const x = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8))
    const y =
      rect.bottom + menuHeight + 8 <= window.innerHeight ? rect.bottom + 4 : Math.max(8, rect.top - menuHeight - 4)
    workspaceMenu.value = { path, x, y }
  }

  function updateWorkspaceMeta(path, patch) {
    const meta = workspaceMeta.value[path]
    if (!meta) return
    workspaceMeta.value = { ...workspaceMeta.value, [path]: { ...meta, ...patch } }
    persistWorkspaceMeta()
  }

  function toggleWorkspacePin(path) {
    const meta = workspaceMeta.value[path]
    if (!meta) return
    updateWorkspaceMeta(path, { pinned: !meta.pinned })
    showSuccess(meta.pinned ? t('已取消置顶') : t('工作区已置顶'))
  }

  function toggleWorkspaceArchive(path) {
    const meta = workspaceMeta.value[path]
    if (!meta) return
    const archiving = !meta.archived
    updateWorkspaceMeta(path, { archived: archiving })
    if (archiving && !showArchived.value && (currentSession.value?.workspace || '') === path) {
      const next = getFilteredSessions()[0]
      if (next) selectSession(next.id)
      else {
        viewState.value.activeSessionId = ''
        currentSessionId.value = ''
        applyDraft('')
        persistViewState()
      }
    }
    showSuccess(archiving ? t('工作区已归档') : t('已取消归档'))
  }

  function editWorkspace(path) {
    const meta = workspaceMeta.value[path]
    if (!meta) return
    workspaceEditPath.value = path
    workspaceForm.value = {
      path,
      name: meta.name,
      description: meta.description,
      icon: meta.icon,
      color: meta.color
    }
    workspaceFormError.value = ''
    workspaceDialogOpen.value = true
  }

  function requestDeleteWorkspace(path) {
    const meta = workspaceMeta.value[path]
    if (!meta) return
    workspaceDeleteTarget.value = { path, name: meta.name }
  }

  async function confirmDeleteWorkspace() {
    const target = workspaceDeleteTarget.value
    workspaceDeleteTarget.value = null
    if (!target) return
    const nextMeta = { ...workspaceMeta.value }
    delete nextMeta[target.path]
    workspaceMeta.value = nextMeta
    persistWorkspaceMeta()
    forgetWorkspaceContext(target.path)
    let changed = false
    for (const session of sessions.value) {
      if (session.workspace === target.path) {
        session.workspace = ''
        changed = true
      }
    }
    if (changed) saveSessions()
    const cleared = await memoryClearProject(target.path)
    if (cleared?.success === false) {
      showError(cleared.error || t('工作区已删除，但项目记忆清空失败'))
      return
    }
    showSuccess(
      cleared?.removed > 0
        ? t('已删除工作区 {name}，并清空项目记忆', { name: target.name })
        : t('已删除工作区 {name}', { name: target.name })
    )
  }

  function handleWorkspaceAction(action) {
    const path = workspaceMenu.value?.path
    if (!path) return
    workspaceMenu.value = null
    if (action === 'pin') toggleWorkspacePin(path)
    else if (action === 'edit') editWorkspace(path)
    else if (action === 'archive') toggleWorkspaceArchive(path)
    else if (action === 'delete') requestDeleteWorkspace(path)
  }

  function createWorkspaceChat(path) {
    createNewChat(path)
    if (collapsedGroups.value[path]) {
      collapsedGroups.value = { ...collapsedGroups.value, [path]: false }
    }
  }

  async function chooseWorkspaceDirectory() {
    const directory = await selectDirectory()
    if (!directory) return
    workspaceForm.value.path = directory
    if (!workspaceForm.value.name.trim()) workspaceForm.value.name = workspaceName(directory)
    workspaceFormError.value = ''
  }

  function submitWorkspace() {
    const path = workspaceForm.value.path.trim()
    const name = workspaceForm.value.name.trim()
    if (!path) {
      workspaceFormError.value = t('请选择项目目录')
      return
    }
    if (!name) {
      workspaceFormError.value = t('请填写工作区名称')
      return
    }
    const editing = Boolean(workspaceEditPath.value)
    const existing = editing ? workspaceMeta.value[path] : null
    if (!editing && workspaceMeta.value[path]) {
      workspaceFormError.value = t('该目录已添加为工作区')
      return
    }
    workspaceMeta.value = {
      ...workspaceMeta.value,
      [path]: {
        name,
        description: workspaceForm.value.description.trim(),
        icon: workspaceForm.value.icon,
        color: workspaceForm.value.color,
        createdAt: existing?.createdAt || Date.now(),
        pinned: existing?.pinned === true,
        archived: existing?.archived === true
      }
    }
    persistWorkspaceMeta()
    workspaceDialogOpen.value = false
    workspaceEditPath.value = ''
    if (editing) {
      showSuccess(t('工作区 {name} 已更新', { name }))
      return
    }
    createNewChat(path)
    if (collapsedGroups.value[path]) {
      collapsedGroups.value = { ...collapsedGroups.value, [path]: false }
    }
    showSuccess(t('已添加工作区 {name}，并创建了新会话', { name }))
  }

  function onWorkspaceDialogKey(event) {
    if (event.key === 'Escape') closeWorkspaceDialog()
  }

  watch(workspaceDialogOpen, (open) => {
    if (open) window.addEventListener('keydown', onWorkspaceDialogKey)
    else window.removeEventListener('keydown', onWorkspaceDialogKey)
  })

  async function openWorkspaceRoot() {
    const workspace = currentSession.value?.workspace || ''
    if (!workspace) {
      await pickWorkspace()
      return
    }
    const result = await openWorkspacePath(workspace, workspace)
    if (result && result.success === false) showError(result.error || t('无法打开工作区'))
  }

  watch(
    () => currentSession.value?.workspace,
    () => {
      refreshWorkspaceInfo()
    }
  )

  return {
    workspaceMeta,
    workspaceMenu,
    workspaceDeleteTarget,
    workspaceEditPath,
    workspaceDialogOpen,
    workspaceForm,
    workspaceFormError,
    workspaceInfo,
    workspaceInfoLoading,
    branchDialogOpen,
    branchDialogLoading,
    branchDialogBranches,
    branchDialogCurrent,
    branchDialogDirty,
    branchDialogChanges,
    branchDialogError,
    branchDialogSwitching,
    branchPopoverStyle,
    branchDialogQuery,
    branchDialogFiltered,
    branchDialogCreating,
    branchDialogNewBranchOpen,
    branchDialogNewBranchName,
    openBranchDialog,
    closeBranchDialog,
    loadBranches,
    switchBranch,
    createBranch,
    workspaceMenuMeta,
    workspaceName,
    workspaceMetaOf,
    workspaceLabel,
    workspaceIconId,
    workspaceIconPath,
    workspaceIconColor,
    workspaceDescription,
    refreshWorkspaceInfo,
    loadWorkspaceMeta,
    persistWorkspaceMeta,
    pickWorkspace,
    openWorkspaceDialog,
    closeWorkspaceDialog,
    closeWorkspaceMenu,
    toggleWorkspaceMenu,
    updateWorkspaceMeta,
    toggleWorkspacePin,
    toggleWorkspaceArchive,
    editWorkspace,
    requestDeleteWorkspace,
    confirmDeleteWorkspace,
    handleWorkspaceAction,
    createWorkspaceChat,
    chooseWorkspaceDirectory,
    submitWorkspace,
    onWorkspaceDialogKey,
    openWorkspaceRoot,
    WORKSPACE_COLORS,
    DEFAULT_WORKSPACE_ICON
  }
}
