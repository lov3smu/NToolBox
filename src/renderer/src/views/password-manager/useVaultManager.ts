import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useToast } from '@/composables'
import { copyToClipboard, copySensitiveToClipboard } from '@/utils/clipboard'
import { MIN_MASTER_PASSWORD_LENGTH, PASSWORD_VAULT_ERRORS, normalizeTags } from '@shared/passwordVault'
import { t } from '@/i18n'
import {
  openExternal,
  passwordEntryDelete,
  passwordEntryReveal,
  passwordEntrySave,
  passwordGroupDelete,
  passwordGroupSave,
  passwordVaultLock,
  passwordVaultSetMasterPassword,
  passwordVaultState,
  passwordVaultUnlock
} from '@/ipc'

export function useVaultManager() {
  const { showSuccess, showError, showWarning } = useToast()

  const groups = ref<any[]>([])
  const entries = ref<any[]>([])
  const selectedGroupId = ref(null)
  const selectedEntryId = ref('')
  const showAll = ref(false)
  const searchText = ref('')
  const activeTag = ref('')
  const sortKey = ref('updatedAt')
  const sortDir = ref('desc')
  const rootExpanded = ref(true)

  const editorVisible = ref(false)
  const creating = ref(false)
  const saving = ref(false)

  const groupEditorVisible = ref(false)
  const groupCreating = ref(false)
  const groupSaving = ref(false)
  const groupNameInput = ref(null)
  const collapsedGroupIds = ref(new Set())

  const contextMenuVisible = ref(false)
  const contextMenuX = ref(0)
  const contextMenuY = ref(0)
  const contextMenuGroup = ref(null)

  const searchInput = ref(null)
  const titleInput = ref(null)
  const formPasswordVisible = ref(false)

  const generatorVisible = ref(false)
  const generatorApply = ref(false)

  const vaultReady = ref(false)
  const vaultInitialized = ref(false)
  const vaultLocked = ref(true)
  const masterInput = ref(null)
  const masterPassword = ref('')
  const masterConfirm = ref('')
  const masterError = ref('')
  const masterBusy = ref(false)

  const confirmVisible = ref(false)
  const confirmTitle = ref('')
  const confirmMessage = ref('')
  let pendingConfirm = null

  function emptyForm(groupId = null) {
    return {
      id: '',
      groupId,
      title: '',
      username: '',
      password: '',
      url: '',
      tagsText: '',
      notes: ''
    }
  }

  const form = ref(emptyForm())

  function emptyGroupForm() {
    return { id: '', parentId: null, name: '', notes: '' }
  }

  const groupForm = ref(emptyGroupForm())

  const selectedEntry = computed(() => entries.value.find((entry) => entry.id === selectedEntryId.value) || null)

  const hasFilter = computed(() => Boolean(searchText.value.trim() || activeTag.value))

  const isRootActive = computed(() => !showAll.value && selectedGroupId.value === null)

  function isGroupActive(group) {
    return !showAll.value && selectedGroupId.value === group.id
  }

  const groupParents = computed(() => new Map(groups.value.map((group) => [group.id, group.parentId || null])))

  const treeNodes = computed(() => {
    if (!rootExpanded.value) return []
    const childrenByParent = new Map()
    for (const group of groups.value) {
      const key = group.parentId || null
      if (!childrenByParent.has(key)) childrenByParent.set(key, [])
      childrenByParent.get(key).push(group)
    }
    const nodes: any[] = []
    const walk = (parentId, depth) => {
      for (const group of childrenByParent.get(parentId) || []) {
        nodes.push({ group, depth })
        if (!collapsedGroupIds.value.has(group.id)) walk(group.id, depth + 1)
      }
    }
    walk(null, 1)
    return nodes
  })

  function hasChildGroups(groupId) {
    return groups.value.some((group) => group.parentId === groupId)
  }

  function isGroupCollapsed(groupId) {
    return collapsedGroupIds.value.has(groupId)
  }

  function toggleGroupExpanded(groupId) {
    const next = new Set(collapsedGroupIds.value)
    if (next.has(groupId)) next.delete(groupId)
    else next.add(groupId)
    collapsedGroupIds.value = next
  }

  function groupInSubtree(groupId, ancestorId) {
    let cursor = groupId
    const seen = new Set()
    while (cursor) {
      if (cursor === ancestorId) return true
      if (seen.has(cursor)) return false
      seen.add(cursor)
      cursor = groupParents.value.get(cursor) || null
    }
    return false
  }

  const scopedEntries = computed(() => {
    if (showAll.value) return entries.value
    if (selectedGroupId.value === null) return entries.value.filter((entry) => !entry.groupId)
    return entries.value.filter((entry) => entry.groupId && groupInSubtree(entry.groupId, selectedGroupId.value))
  })

  function compareEntries(a, b) {
    const direction = sortDir.value === 'asc' ? 1 : -1
    const key = sortKey.value
    const left = String(a[key] ?? '')
    const right = String(b[key] ?? '')
    return left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' }) * direction
  }

  const visibleEntries = computed(() => {
    const keyword = searchText.value.trim().toLowerCase()
    const list = scopedEntries.value.filter((entry) => {
      if (activeTag.value && !entry.tags.includes(activeTag.value)) return false
      if (!keyword) return true
      const haystack = [entry.title, entry.username, entry.url, entry.notes, ...entry.tags].join(' ').toLowerCase()
      return haystack.includes(keyword)
    })
    return list.slice().sort(compareEntries)
  })

  const rootCount = computed(() => entries.value.filter((entry) => !entry.groupId).length)

  const allTags = computed(() => {
    const seen = new Set()
    const tags: any[] = []
    for (const entry of entries.value) {
      for (const tag of entry.tags) {
        const key = tag.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        tags.push(tag)
      }
    }
    return tags
  })

  const tagCounts = computed(() => {
    const counts = new Map()
    for (const entry of entries.value) {
      for (const tag of entry.tags) counts.set(tag, (counts.get(tag) || 0) + 1)
    }
    return counts
  })

  const scopeLabel = computed(() => {
    if (showAll.value) return t('所有条目')
    if (!selectedGroupId.value) return t('根分组')
    return groups.value.find((group) => group.id === selectedGroupId.value)?.name || t('根分组')
  })

  const editorGroupName = computed(() => {
    if (!form.value.groupId) return t('根分组')
    return groups.value.find((group) => group.id === form.value.groupId)?.name || t('根分组')
  })

  const groupModalTitle = computed(() => {
    if (!groupCreating.value) return t('编辑分组')
    return groupForm.value.parentId ? t('新建子分组') : t('新建分组')
  })

  const groupParentLabel = computed(() => {
    if (!groupForm.value.parentId) return t('根分组')
    return groups.value.find((group) => group.id === groupForm.value.parentId)?.name || t('根分组')
  })

  const parsedTags = computed(() => normalizeTags(form.value.tagsText))

  function groupEntryCount(groupId) {
    return entries.value.filter((entry) => entry.groupId && groupInSubtree(entry.groupId, groupId)).length
  }

  function toggleSort(key) {
    if (sortKey.value === key) {
      sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc'
      return
    }
    sortKey.value = key
    sortDir.value = key === 'updatedAt' ? 'desc' : 'asc'
  }

  function selectGroup(groupId) {
    showAll.value = false
    selectedGroupId.value = groupId
    selectedEntryId.value = ''
  }

  function selectAllEntries() {
    showAll.value = true
    selectedGroupId.value = null
    selectedEntryId.value = ''
  }

  function clearFilters() {
    searchText.value = ''
    activeTag.value = ''
  }

  function toggleTag(tag) {
    activeTag.value = activeTag.value === tag ? '' : tag
  }

  function applyState(result) {
    if (!result?.success) return false
    groups.value = Array.isArray(result.groups) ? result.groups : []
    entries.value = Array.isArray(result.entries) ? result.entries : []
    if (selectedGroupId.value && !groups.value.some((group) => group.id === selectedGroupId.value)) {
      selectedGroupId.value = null
      showAll.value = false
    }
    if (selectedEntryId.value && !entries.value.some((entry) => entry.id === selectedEntryId.value)) {
      selectedEntryId.value = ''
    }
    if (activeTag.value && !allTags.value.includes(activeTag.value)) activeTag.value = ''
    const groupIds = new Set(groups.value.map((group) => group.id))
    collapsedGroupIds.value = new Set([...collapsedGroupIds.value].filter((id) => groupIds.has(id)))
    return true
  }

  function errorText(code) {
    switch (code) {
      case PASSWORD_VAULT_ERRORS.GROUP_NAME_REQUIRED:
        return t('请输入分组名称')
      case PASSWORD_VAULT_ERRORS.GROUP_NAME_DUPLICATE:
        return t('分组名称已存在')
      case PASSWORD_VAULT_ERRORS.GROUP_NOT_FOUND:
        return t('分组不存在')
      case PASSWORD_VAULT_ERRORS.ENTRY_TITLE_REQUIRED:
        return t('请输入标题')
      case PASSWORD_VAULT_ERRORS.ENTRY_NOT_FOUND:
        return t('密码条目不存在')
      case PASSWORD_VAULT_ERRORS.VAULT_LOCKED:
        return t('密码保险库已锁定')
      case PASSWORD_VAULT_ERRORS.VAULT_UNAVAILABLE:
        return t('密码保险库数据无法解密，请检查密钥文件或从备份恢复')
      case PASSWORD_VAULT_ERRORS.MASTER_PASSWORD_REQUIRED:
        return t('请输入管理密码')
      case PASSWORD_VAULT_ERRORS.MASTER_PASSWORD_TOO_SHORT:
        return t('管理密码至少需要 8 个字符')
      case PASSWORD_VAULT_ERRORS.MASTER_PASSWORD_TOO_LONG:
        return t('管理密码不能超过 128 个字符')
      case PASSWORD_VAULT_ERRORS.MASTER_PASSWORD_INCORRECT:
        return t('管理密码错误')
      case PASSWORD_VAULT_ERRORS.MASTER_PASSWORD_ALREADY_SET:
        return t('管理密码已设置')
      case PASSWORD_VAULT_ERRORS.MASTER_PASSWORD_NOT_SET:
        return t('请先设置管理密码')
      default:
        return t('操作失败')
    }
  }

  async function loadState() {
    const result = await passwordVaultState()
    if (!result?.success) {
      showError(errorText(result?.error) || t('加载密码保险库失败'))
      return
    }
    if (result.locked) {
      vaultInitialized.value = Boolean(result.initialized)
      vaultLocked.value = true
      groups.value = []
      entries.value = []
      selectedEntryId.value = ''
      vaultReady.value = true
      await nextTick()
      masterInput.value?.focus()
      return
    }
    if (!applyState(result)) {
      showError(t('加载密码保险库失败'))
      return
    }
    vaultInitialized.value = true
    vaultLocked.value = false
    vaultReady.value = true
  }

  async function submitMasterPassword() {
    if (masterBusy.value) return
    masterError.value = ''
    const password = masterPassword.value
    const settingUp = !vaultInitialized.value
    if (!password) {
      masterError.value = t('请输入管理密码')
      return
    }
    if (settingUp) {
      if (password.length < MIN_MASTER_PASSWORD_LENGTH) {
        masterError.value = t('管理密码至少需要 8 个字符')
        return
      }
      if (password !== masterConfirm.value) {
        masterError.value = t('两次输入的管理密码不一致')
        return
      }
    }

    masterBusy.value = true
    try {
      const result = settingUp ? await passwordVaultSetMasterPassword(password) : await passwordVaultUnlock(password)
      if (!result?.success) {
        masterError.value = errorText(result?.error)
        return
      }
      vaultInitialized.value = true
      vaultLocked.value = false
      masterPassword.value = ''
      masterConfirm.value = ''
      applyState(result)
      showSuccess(settingUp ? t('管理密码已设置') : t('密码保险库已解锁'))
    } finally {
      masterBusy.value = false
    }
  }

  watch(vaultLocked, async (locked) => {
    if (!locked) return
    await nextTick()
    masterInput.value?.focus()
  })

  function loadForm(entry) {
    form.value = {
      id: entry.id,
      groupId: entry.groupId,
      title: entry.title,
      username: entry.username,
      password: '',
      url: entry.url,
      tagsText: entry.tags.join(', '),
      notes: entry.notes
    }
  }

  async function openCreateEntry(groupId = undefined) {
    creating.value = true
    formPasswordVisible.value = false
    const target = groupId === undefined ? (showAll.value ? null : selectedGroupId.value) : groupId
    form.value = emptyForm(target ?? null)
    editorVisible.value = true
    await nextTick()
    titleInput.value?.focus()
  }

  async function openEditEntry(entry = selectedEntry.value) {
    if (!entry) return
    selectedEntryId.value = entry.id
    creating.value = false
    formPasswordVisible.value = false
    loadForm(entry)
    editorVisible.value = true
    await nextTick()
    titleInput.value?.focus()
  }

  function closeEditor() {
    editorVisible.value = false
    creating.value = false
    formPasswordVisible.value = false
    generatorVisible.value = false
    form.value = emptyForm()
  }

  async function saveEntry() {
    if (saving.value) return
    if (!form.value.title.trim()) {
      showWarning(t('请输入标题'))
      return
    }
    saving.value = true
    try {
      const result = await passwordEntrySave({
        id: form.value.id || undefined,
        groupId: form.value.groupId ?? null,
        title: form.value.title,
        username: form.value.username,
        password: form.value.password,
        url: form.value.url,
        tags: parsedTags.value,
        notes: form.value.notes
      })
      if (!applyState(result)) {
        showError(errorText(result?.error))
        return
      }
      creating.value = false
      editorVisible.value = false
      selectedEntryId.value = result.id || ''
      showSuccess(t('密码已保存'))
    } finally {
      saving.value = false
    }
  }

  async function copyFormPassword() {
    let password = form.value.password
    if (!password && form.value.id) {
      const result = await passwordEntryReveal(form.value.id)
      if (!result?.success) {
        showError(errorText(result?.error))
        return
      }
      password = result.password || ''
    }
    if (!password) {
      showWarning(t('暂无密码'))
      return
    }
    await copySecretText(password)
  }

  async function copyEntryPassword(entry) {
    if (!entry.hasPassword) {
      showWarning(t('暂无密码'))
      return
    }
    const result = await passwordEntryReveal(entry.id)
    if (!result?.success) {
      showError(errorText(result?.error))
      return
    }
    if (!result.password) {
      showWarning(t('暂无密码'))
      return
    }
    await copySecretText(result.password)
  }

  async function copySecretText(value) {
    if (!value) return
    const copied = await copySensitiveToClipboard(value)
    if (copied) showSuccess(t('已复制密码，30 秒后自动清除'))
    else showError(t('复制失败'))
  }

  async function copyText(value) {
    if (!value) return
    const copied = await copyToClipboard(value)
    if (copied) showSuccess(t('已复制到剪贴板'))
    else showError(t('复制失败'))
  }

  function openUrl(value) {
    let url = String(value || '').trim()
    if (!url) return
    if (!/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(url)) url = `https://${url}`
    openExternal(url)
  }

  async function toggleFormPassword() {
    if (form.value.id && !form.value.password) {
      const result = await passwordEntryReveal(form.value.id)
      if (!result?.success) {
        showError(errorText(result?.error))
        return
      }
      form.value.password = result.password || ''
    }
    formPasswordVisible.value = !formPasswordVisible.value
  }

  function openGenerator(applyToEntry = false) {
    generatorApply.value = applyToEntry
    generatorVisible.value = true
  }

  function closeGenerator() {
    generatorVisible.value = false
  }

  function applyGeneratedPassword(password) {
    if (!editorVisible.value) return
    form.value.password = password
    formPasswordVisible.value = true
    closeGenerator()
  }

  async function startCreateGroup(parentId = null) {
    groupCreating.value = true
    groupForm.value = { ...emptyGroupForm(), parentId: parentId || null }
    if (parentId) collapsedGroupIds.value = new Set([...collapsedGroupIds.value].filter((id) => id !== parentId))
    groupEditorVisible.value = true
    await nextTick()
    groupNameInput.value?.focus()
  }

  async function startEditGroup(group) {
    groupCreating.value = false
    groupForm.value = {
      id: group.id,
      parentId: group.parentId || null,
      name: group.name,
      notes: group.notes || ''
    }
    groupEditorVisible.value = true
    await nextTick()
    groupNameInput.value?.focus()
  }

  function openGroupContextMenu(event, group) {
    const menuWidth = 196
    const menuHeight = group ? 188 : 104
    const padding = 8
    contextMenuX.value = Math.min(event.clientX, window.innerWidth - menuWidth - padding)
    contextMenuY.value = Math.min(event.clientY, window.innerHeight - menuHeight - padding)
    contextMenuGroup.value = group
    contextMenuVisible.value = true
  }

  function closeGroupContextMenu() {
    contextMenuVisible.value = false
    contextMenuGroup.value = null
  }

  function handleContextAction(action) {
    const group = contextMenuGroup.value
    closeGroupContextMenu()
    switch (action) {
      case 'subgroup':
        startCreateGroup(group?.id || null)
        break
      case 'group':
        startCreateGroup()
        break
      case 'entry':
        openCreateEntry(group?.id ?? null)
        break
      case 'edit':
        if (group) startEditGroup(group)
        break
      case 'delete':
        if (group) confirmDeleteGroup(group)
        break
    }
  }

  function handleContextKeydown(event) {
    if (event.key === 'Escape' && contextMenuVisible.value) closeGroupContextMenu()
  }

  function closeGroupEditor() {
    groupEditorVisible.value = false
    groupCreating.value = false
    groupForm.value = emptyGroupForm()
  }

  async function saveGroup() {
    if (groupSaving.value) return
    if (!groupForm.value.name.trim()) {
      showWarning(t('请输入分组名称'))
      return
    }
    groupSaving.value = true
    try {
      const result = await passwordGroupSave({
        id: groupForm.value.id || undefined,
        parentId: groupForm.value.parentId ?? null,
        name: groupForm.value.name,
        notes: groupForm.value.notes
      })
      if (!applyState(result)) {
        showError(errorText(result?.error))
        return
      }
      const savedId = result.id || groupForm.value.id
      closeGroupEditor()
      if (savedId) selectGroup(savedId)
      showSuccess(t('分组已保存'))
    } finally {
      groupSaving.value = false
    }
  }

  function openConfirm(title, message, action) {
    confirmTitle.value = title
    confirmMessage.value = message
    pendingConfirm = action
    confirmVisible.value = true
  }

  function handleConfirm() {
    const action = pendingConfirm
    closeConfirm()
    action?.()
  }

  function closeConfirm() {
    confirmVisible.value = false
    pendingConfirm = null
  }

  function confirmDeleteGroup(group) {
    openConfirm(
      t('删除分组'),
      t('删除分组「{name}」？子分组将移至上一级，分组内的条目将移至根分组。', { name: group.name }),
      async () => {
        const result = await passwordGroupDelete(group.id)
        if (!applyState(result)) {
          showError(errorText(result?.error))
          return
        }
        if (selectedGroupId.value === group.id) selectGroup(null)
        if (form.value.groupId === group.id) form.value.groupId = null
        if (groupForm.value.id === group.id) closeGroupEditor()
        showSuccess(t('分组已删除'))
      }
    )
  }

  function confirmDeleteEntry(entry) {
    if (!entry) return
    openConfirm(t('删除密码'), t('删除密码条目「{title}」？此操作不可撤销。', { title: entry.title }), async () => {
      const result = await passwordEntryDelete(entry.id)
      if (!applyState(result)) {
        showError(errorText(result?.error))
        return
      }
      if (selectedEntryId.value === entry.id) selectedEntryId.value = ''
      if (form.value.id === entry.id) closeEditor()
      showSuccess(t('密码已删除'))
    })
  }

  function handleShortcut(event) {
    if (vaultLocked.value || editorVisible.value || groupEditorVisible.value || generatorVisible.value) return
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault()
      searchInput.value?.focus()
      searchInput.value?.select()
    }
  }

  function handleModalKeydown(event) {
    if (event.key !== 'Escape' || confirmVisible.value || generatorVisible.value) return
    if (editorVisible.value) {
      event.stopPropagation()
      closeEditor()
      return
    }
    if (groupEditorVisible.value) {
      event.stopPropagation()
      closeGroupEditor()
    }
  }

  watch([editorVisible, groupEditorVisible], ([entryOpen, groupOpen]) => {
    if (entryOpen || groupOpen) window.addEventListener('keydown', handleModalKeydown, true)
    else window.removeEventListener('keydown', handleModalKeydown, true)
  })

  onMounted(() => {
    loadState()
    window.addEventListener('keydown', handleShortcut)
    window.addEventListener('keydown', handleContextKeydown)
    window.addEventListener('resize', closeGroupContextMenu)
    window.addEventListener('scroll', closeGroupContextMenu, true)
  })

  onUnmounted(() => {
    if (vaultInitialized.value && !vaultLocked.value) passwordVaultLock().catch(() => {})
    window.removeEventListener('keydown', handleShortcut)
    window.removeEventListener('keydown', handleModalKeydown, true)
    window.removeEventListener('keydown', handleContextKeydown)
    window.removeEventListener('resize', closeGroupContextMenu)
    window.removeEventListener('scroll', closeGroupContextMenu, true)
  })

  return {
    showSuccess,
    showError,
    showWarning,
    groups,
    entries,
    selectedGroupId,
    selectedEntryId,
    showAll,
    searchText,
    activeTag,
    sortKey,
    sortDir,
    rootExpanded,
    editorVisible,
    creating,
    saving,
    groupEditorVisible,
    groupCreating,
    groupSaving,
    groupNameInput,
    collapsedGroupIds,
    contextMenuVisible,
    contextMenuX,
    contextMenuY,
    contextMenuGroup,
    searchInput,
    titleInput,
    formPasswordVisible,
    generatorVisible,
    generatorApply,
    vaultReady,
    vaultInitialized,
    vaultLocked,
    masterInput,
    masterPassword,
    masterConfirm,
    masterError,
    masterBusy,
    confirmVisible,
    confirmTitle,
    confirmMessage,
    pendingConfirm,
    emptyForm,
    form,
    emptyGroupForm,
    groupForm,
    selectedEntry,
    hasFilter,
    isRootActive,
    isGroupActive,
    groupParents,
    treeNodes,
    hasChildGroups,
    isGroupCollapsed,
    toggleGroupExpanded,
    groupInSubtree,
    scopedEntries,
    compareEntries,
    visibleEntries,
    rootCount,
    allTags,
    tagCounts,
    scopeLabel,
    editorGroupName,
    groupModalTitle,
    groupParentLabel,
    parsedTags,
    groupEntryCount,
    toggleSort,
    selectGroup,
    selectAllEntries,
    clearFilters,
    toggleTag,
    applyState,
    errorText,
    loadState,
    submitMasterPassword,
    loadForm,
    openCreateEntry,
    openEditEntry,
    closeEditor,
    saveEntry,
    copyFormPassword,
    copyEntryPassword,
    copySecretText,
    copyText,
    openUrl,
    toggleFormPassword,
    openGenerator,
    closeGenerator,
    applyGeneratedPassword,
    startCreateGroup,
    startEditGroup,
    openGroupContextMenu,
    closeGroupContextMenu,
    handleContextAction,
    handleContextKeydown,
    closeGroupEditor,
    saveGroup,
    openConfirm,
    handleConfirm,
    closeConfirm,
    confirmDeleteGroup,
    confirmDeleteEntry,
    handleShortcut,
    handleModalKeydown
  }
}
