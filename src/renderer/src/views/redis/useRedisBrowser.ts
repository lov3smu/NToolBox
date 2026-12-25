import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { t } from '@/i18n'
import { getLastIpcError, redisGetValue, redisKeyInfo, redisMutate, redisScan } from '@/ipc'
import { REDIS_VALUE_PAGE_SIZE, normalizeRedisKeyPattern } from '@shared/redisClient'
import { copyToClipboard } from '@/utils/clipboard'
import { buildRedisKeyTree, flattenRedisKeyTree } from './redisKeyTree'
import { computeLiveTtl } from './redisFormat'
import { toPlainRecord, unwrapResult } from './redisState'

function emptyValue() {
  return { type: '', cursor: '0', total: 0, items: [], truncated: false }
}

const VIEW_MODE_KEY = 'redisKeyViewMode'

function readViewMode() {
  try {
    return localStorage.getItem(VIEW_MODE_KEY) === 'list' ? 'list' : 'tree'
  } catch {
    return 'tree'
  }
}

export function useRedisBrowser(state) {
  const { selectedConnection, connected, activeDb, readOnly, showError, showSuccess } = state

  const keys = ref<any[]>([])
  const scanCursor = ref('0')
  const scanDone = ref(true)
  const scanLoading = ref(false)
  const scanPattern = ref('')
  const scanType = ref('')
  const scanCount = ref(200)
  const totalLoaded = ref(0)
  const selectedKey = ref('')
  const keyInfo = ref<any>(null)
  const value = ref<any>(emptyValue())
  const valueLoading = ref(false)
  const valueMatch = ref('')
  const showCreateKey = ref(false)
  const newKeyDraft = ref<any>({ key: '', type: 'string', field: '', value: '', score: '0' })
  const viewMode = ref(readViewMode())
  const collapsedFolders = ref<string[]>([])
  const keyMenu = ref({ show: false, x: 0, y: 0, key: '', type: '' })
  const renameOpen = ref(false)
  const renameTarget = ref('')
  const renameDraft = ref('')
  const ttlOpen = ref(false)
  const ttlTarget = ref('')
  const ttlDraft = ref('')
  const confirmDeleteOpen = ref(false)
  const pendingDeleteKey = ref('')

  // 详情页 TTL 本地倒计时：取回 pttl 后每秒按流逝时间递减，归零自动重载一次
  const ttlClock = ref(Date.now())
  const ttlFetchedAt = ref(Date.now())
  let ttlTimer = 0
  let ttlExpiredHandled = false

  const liveTtl = computed(() => computeLiveTtl(keyInfo.value?.ttl, ttlFetchedAt.value, ttlClock.value))

  watch(liveTtl, (value) => {
    if (value !== 0 || ttlExpiredHandled) return
    if (!selectedKey.value || !connected.value) return
    ttlExpiredHandled = true
    void handleTtlExpired()
  })

  const treeRows = computed(() => flattenRedisKeyTree(buildRedisKeyTree(keys.value), collapsedFolders.value))

  function setViewMode(mode) {
    const next = mode === 'list' ? 'list' : 'tree'
    viewMode.value = next
    try {
      localStorage.setItem(VIEW_MODE_KEY, next)
    } catch {
      // 存储不可用时仅本次会话生效
    }
  }

  function isFolderCollapsed(id) {
    return collapsedFolders.value.includes(String(id || ''))
  }

  function toggleFolder(id) {
    const folder = String(id || '')
    if (!folder) return
    collapsedFolders.value = isFolderCollapsed(folder)
      ? collapsedFolders.value.filter((item) => item !== folder)
      : [...collapsedFolders.value, folder]
  }

  function showKeyMenu(event, item) {
    const key = String(item?.key || '')
    if (!key) return
    keyMenu.value = {
      show: true,
      x: Number(event?.clientX) || 0,
      y: Number(event?.clientY) || 0,
      key,
      type: String(item?.type || '')
    }
  }

  function hideKeyMenu() {
    if (keyMenu.value.show) keyMenu.value = { ...keyMenu.value, show: false }
  }

  function onWindowClick() {
    hideKeyMenu()
  }

  onMounted(() => {
    window.addEventListener('click', onWindowClick)
    ttlTimer = window.setInterval(() => {
      ttlClock.value = Date.now()
    }, 1000)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('click', onWindowClick)
    window.clearInterval(ttlTimer)
  })

  function requireConnection() {
    if (!selectedConnection.value || !connected.value) {
      showError(t('请先连接 Redis'))
      return null
    }
    return selectedConnection.value
  }

  async function scanPage({ append = false } = {}) {
    const connection = requireConnection()
    if (!connection) return
    if (append && (scanLoading.value || scanDone.value)) return
    scanLoading.value = true
    try {
      const result = unwrapResult(
        await redisScan(connection.name, {
          cursor: append ? scanCursor.value : '0',
          pattern: normalizeRedisKeyPattern(scanPattern.value),
          type: scanType.value,
          count: scanCount.value,
          db: activeDb.value
        })
      )
      const merged = append ? [...keys.value] : []
      const known = new Set(merged.map((item) => item.key))
      for (const item of result.items || []) {
        if (known.has(item.key)) continue
        known.add(item.key)
        merged.push(item)
      }
      keys.value = merged
      totalLoaded.value = merged.length
      scanCursor.value = String(result.cursor ?? '0')
      scanDone.value = scanCursor.value === '0'
    } catch (error) {
      showError(error?.message || t('扫描键失败'))
    } finally {
      scanLoading.value = false
    }
  }

  function refreshKeys() {
    if (!requireConnection()) return
    scanCursor.value = '0'
    scanDone.value = true
    return scanPage({ append: false })
  }

  function loadMoreKeys() {
    if (scanDone.value) return
    return scanPage({ append: true })
  }

  function clearSelection() {
    selectedKey.value = ''
    keyInfo.value = null
    value.value = emptyValue()
    valueMatch.value = ''
  }

  async function loadValue({ reset = true } = {}) {
    const connection = requireConnection()
    if (!connection || !selectedKey.value) return
    if (!reset && (valueLoading.value || !value.value.cursor || value.value.cursor === '0')) return
    valueLoading.value = true
    try {
      const result = unwrapResult(
        await redisGetValue(connection.name, {
          key: selectedKey.value,
          cursor: reset ? '0' : value.value.cursor,
          count: REDIS_VALUE_PAGE_SIZE,
          match: valueMatch.value,
          db: activeDb.value
        })
      )
      if (reset) value.value = { ...emptyValue(), ...result }
      else value.value = { ...result, items: [...value.value.items, ...(result.items || [])] }
    } catch (error) {
      if (reset) value.value = emptyValue()
      showError(error?.message || t('读取键值失败'))
    } finally {
      valueLoading.value = false
    }
  }

  async function loadKeyInfo() {
    const connection = requireConnection()
    if (!connection || !selectedKey.value) return
    try {
      keyInfo.value = unwrapResult(await redisKeyInfo(connection.name, selectedKey.value, activeDb.value))
      ttlFetchedAt.value = Date.now()
      ttlExpiredHandled = false
    } catch (error) {
      keyInfo.value = null
      ttlExpiredHandled = false
      showError(error?.message || t('读取键信息失败'))
    }
  }

  async function selectKey(key) {
    selectedKey.value = key
    keyInfo.value = null
    value.value = emptyValue()
    valueMatch.value = ''
    await Promise.all([loadKeyInfo(), loadValue({ reset: true })])
  }

  async function reloadSelection() {
    await Promise.all([loadKeyInfo(), loadValue({ reset: true })])
  }

  // 倒计时归零：重新读键信息确认真实状态，键已消失则收起详情并从列表移除
  async function handleTtlExpired() {
    await loadKeyInfo()
    const info = keyInfo.value
    if (info && info.type !== 'none' && info.exists !== false) return
    const key = selectedKey.value
    keys.value = keys.value.filter((item) => item.key !== key)
    totalLoaded.value = keys.value.length
    clearSelection()
  }

  async function mutate(payload, { message = t('操作成功'), refreshList = false } = {}) {
    const connection = requireConnection()
    if (!connection) return false
    try {
      unwrapResult(
        await redisMutate(
          connection.name,
          toPlainRecord({ ...payload, key: payload.key ?? selectedKey.value, db: activeDb.value })
        )
      )
      showSuccess(message)
      if (refreshList) await refreshKeys()
      return true
    } catch (error) {
      showError(error?.message || t('操作失败'))
      return false
    }
  }

  async function deleteKey(key = selectedKey.value) {
    const success = await mutate({ action: 'deleteKey', key }, { message: t('键已删除'), refreshList: true })
    if (success && key === selectedKey.value) clearSelection()
    return success
  }

  async function renameKey(newKey, oldKey = selectedKey.value) {
    const success = await mutate(
      { action: 'rename', key: oldKey, newKey },
      { message: t('键已重命名'), refreshList: true }
    )
    if (!success) return false
    if (oldKey === selectedKey.value) {
      selectedKey.value = newKey
      await reloadSelection()
    }
    return true
  }

  async function setTtl(seconds, key = selectedKey.value) {
    const success = await mutate({ action: 'expire', key, ttl: seconds }, { message: t('已设置过期时间') })
    if (success && key === selectedKey.value) await loadKeyInfo()
    return success
  }

  async function persistKey(key = selectedKey.value) {
    const success = await mutate({ action: 'persist', key }, { message: t('已移除过期时间') })
    if (success && key === selectedKey.value) await loadKeyInfo()
    return success
  }

  async function copyKeyName(key = selectedKey.value) {
    const ok = await copyToClipboard(String(key || ''))
    if (ok) showSuccess(t('已复制到剪贴板'))
    else showError(t('复制失败'))
    return ok
  }

  function openRenameDialog(key = selectedKey.value) {
    const target = String(key || '')
    if (!target) return
    renameTarget.value = target
    renameDraft.value = target
    renameOpen.value = true
  }

  async function submitRenameDialog() {
    const next = renameDraft.value.trim()
    if (!next || next === renameTarget.value) {
      renameOpen.value = false
      return
    }
    const success = await renameKey(next, renameTarget.value)
    if (success) renameOpen.value = false
  }

  function openTtlDialog(key = selectedKey.value) {
    const target = String(key || '')
    if (!target) return
    ttlTarget.value = target
    const ttl = target === selectedKey.value ? liveTtl.value : null
    ttlDraft.value = typeof ttl === 'number' && ttl > 0 ? String(Math.ceil(ttl / 1000)) : ''
    ttlOpen.value = true
  }

  async function submitTtlDialog() {
    const seconds = Math.trunc(Number(ttlDraft.value))
    const target = ttlTarget.value
    ttlOpen.value = false
    if (!Number.isFinite(seconds) || seconds <= 0) await persistKey(target)
    else await setTtl(seconds, target)
  }

  function askDeleteKey(key = selectedKey.value) {
    const target = String(key || '')
    if (!target) return
    pendingDeleteKey.value = target
    confirmDeleteOpen.value = true
  }

  async function confirmDeleteKey() {
    confirmDeleteOpen.value = false
    const target = pendingDeleteKey.value
    pendingDeleteKey.value = ''
    if (target) await deleteKey(target)
  }

  function startCreateKey() {
    newKeyDraft.value = { key: '', type: 'string', field: '', value: '', score: '0' }
    showCreateKey.value = true
  }

  async function submitCreateKey() {
    const draft = newKeyDraft.value
    const key = String(draft.key || '').trim()
    if (!key) {
      showError(t('键名不能为空'))
      return false
    }
    let payload = null
    if (draft.type === 'string') payload = { action: 'setString', key, value: draft.value }
    else if (draft.type === 'hash') payload = { action: 'hashSet', key, field: draft.field, value: draft.value }
    else if (draft.type === 'list') payload = { action: 'listPushRight', key, value: draft.value }
    else if (draft.type === 'set') payload = { action: 'setAdd', key, value: draft.value }
    else if (draft.type === 'zset') payload = { action: 'zsetAdd', key, value: draft.value, score: draft.score }
    if (!payload) return false
    if (draft.type === 'hash' && !String(draft.field || '').trim()) {
      showError(t('字段名不能为空'))
      return false
    }
    const success = await mutate(payload, { message: t('键已创建'), refreshList: true })
    if (success) {
      showCreateKey.value = false
      await selectKey(key)
    }
    return success
  }

  function resetForConnectionChange() {
    keys.value = []
    scanCursor.value = '0'
    scanDone.value = true
    totalLoaded.value = 0
    collapsedFolders.value = []
    hideKeyMenu()
    renameOpen.value = false
    ttlOpen.value = false
    confirmDeleteOpen.value = false
    clearSelection()
  }

  function lastError() {
    return getLastIpcError()
  }

  return {
    readOnly,
    keys,
    scanCursor,
    scanDone,
    scanLoading,
    scanPattern,
    scanType,
    scanCount,
    totalLoaded,
    selectedKey,
    keyInfo,
    liveTtl,
    value,
    valueLoading,
    valueMatch,
    showCreateKey,
    newKeyDraft,
    viewMode,
    setViewMode,
    treeRows,
    isFolderCollapsed,
    toggleFolder,
    keyMenu,
    showKeyMenu,
    hideKeyMenu,
    renameOpen,
    renameDraft,
    ttlOpen,
    ttlDraft,
    confirmDeleteOpen,
    pendingDeleteKey,
    openRenameDialog,
    submitRenameDialog,
    openTtlDialog,
    submitTtlDialog,
    askDeleteKey,
    confirmDeleteKey,
    copyKeyName,
    refreshKeys,
    loadMoreKeys,
    clearSelection,
    selectKey,
    loadValue,
    loadKeyInfo,
    reloadSelection,
    mutate,
    deleteKey,
    renameKey,
    setTtl,
    persistKey,
    startCreateKey,
    submitCreateKey,
    resetForConnectionChange,
    lastError
  }
}
