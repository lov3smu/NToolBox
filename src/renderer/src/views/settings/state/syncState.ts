import { computed, ref } from 'vue'
import {
  managedProfileApply,
  managedProfileClear,
  managedProfileFetch,
  managedProfileGet,
  managedProfilePick,
  managedProfileRefresh,
  reloadConfig,
  syncClear,
  syncGetStatus,
  syncNow,
  syncPickDirectory,
  syncPreview,
  syncSetAutoSync,
  syncSetDeviceName,
  syncSetPassphrase,
  syncSetSections
} from '@/ipc'
import { SYNC_SECTION_IDS } from '@shared/syncBundle'
import { MANAGED_PROFILE_PATHS } from '@shared/managedProfile'
import { t } from '@/i18n'

export function createSyncState({ flush, showError, showSuccess }) {
  function defaultSyncInfo() {
    return {
      configured: false,
      directory: '',
      deviceName: '',
      lastSyncAt: '',
      lastResult: null,
      disabledSections: [],
      autoSync: false,
      passphraseSet: false,
      remoteExists: false,
      remoteEncrypted: false,
      remoteUpdatedAt: '',
      remoteNewer: false,
      remoteError: ''
    }
  }

  const syncInfo = ref(defaultSyncInfo())
  const syncBusy = ref(false)
  const syncDeviceNameDraft = ref('')
  const syncPassphraseDraft = ref('')
  const syncConfirm = ref({
    visible: false,
    applied: [],
    pushed: [],
    conflicts: [],
    remoteDevice: '',
    remoteUpdatedAt: ''
  })
  const syncForceConfirm = ref({ visible: false, code: '' })

  const SYNC_SECTION_LABELS = {
    appearance: '外观',
    shortcuts: '快捷键',
    workspace: '工作台布局',
    notifications: '通知',
    clipboard: '剪贴板',
    network: '镜像源',
    database: '数据库偏好',
    sql_generator: 'SQL 生成器',
    recipes: 'Recipe 链',
    ai: 'AI 行为',
    memory: '记忆开关',
    http: 'HTTP 工作区'
  }

  const syncSectionItems = computed(() =>
    SYNC_SECTION_IDS.map((id) => ({
      id,
      label: t(SYNC_SECTION_LABELS[id]),
      enabled: !(syncInfo.value.disabledSections || []).includes(id)
    }))
  )

  function syncSectionNames(ids) {
    return (ids || []).map((id) => t(SYNC_SECTION_LABELS[id] || id)).join('、')
  }

  const SYNC_ERROR_MESSAGES = {
    'not-configured': '请先选择共享的同步文件夹',
    'missing-directory': '同步文件夹不存在或不可写',
    'invalid-directory': '请选择可写的文件夹',
    'remote-invalid': '同步文件格式无效，已保留原文件未覆盖',
    'remote-size': '同步文件过大，已跳过',
    'read-failed': '读取同步文件失败',
    'write-failed': '写入同步文件失败',
    'save-failed': '保存同步设置失败',
    'clear-failed': '清除同步状态失败',
    locked: '同步文件已加密，请先设置正确的同步口令',
    plaintext: '同步文件未加密，与当前同步口令不匹配',
    'invalid-name': '设备名称不能为空且不超过 60 个字符',
    'invalid-sections': '同步范围无效',
    'invalid-value': '参数无效',
    'invalid-passphrase': '同步口令过长（最多 128 个字符）',
    'passphrase-failed': '保存同步口令失败',
    unavailable: '同步功能不可用'
  }

  function syncErrorMessage(code) {
    return t(SYNC_ERROR_MESSAGES[code] || '跨设备同步失败')
  }

  const syncConfirmMessage = computed(() => {
    const confirm = syncConfirm.value
    if (!confirm.visible) return ''
    const parts: any[] = []
    if (confirm.applied?.length) parts.push(t('将应用：{sections}', { sections: syncSectionNames(confirm.applied) }))
    if (confirm.pushed?.length) parts.push(t('将推送：{sections}', { sections: syncSectionNames(confirm.pushed) }))
    if (confirm.conflicts?.length) {
      parts.push(t('冲突按较新修改合并：{sections}', { sections: syncSectionNames(confirm.conflicts) }))
    }
    if (confirm.remoteDevice) parts.push(t('共享文件最近写入设备：{device}', { device: confirm.remoteDevice }))
    return parts.join('；')
  })

  const syncForceMessage = computed(() => {
    const code = syncForceConfirm.value.code
    if (!code) return ''
    return t('{reason}。继续将先备份原共享文件，再用本机设置覆盖。', { reason: syncErrorMessage(code) })
  })

  const syncRemoteHint = computed(() => {
    const info = syncInfo.value
    if (!info.configured) return ''
    if (info.remoteError) return t('共享文件状态：{status}', { status: syncErrorMessage(info.remoteError) })
    if (info.remoteNewer) return t('共享文件有更新，点击立即同步查看并应用')
    return ''
  })

  async function loadSyncInfo() {
    const info = await syncGetStatus()
    syncInfo.value = info && typeof info === 'object' ? { ...defaultSyncInfo(), ...info } : defaultSyncInfo()
    if (!syncDeviceNameDraft.value) syncDeviceNameDraft.value = syncInfo.value.deviceName || ''
  }

  async function pickSyncDirectory() {
    if (syncBusy.value) return
    syncBusy.value = true
    try {
      const result = await syncPickDirectory()
      if (result?.canceled) return
      if (!result?.success) {
        showError(syncErrorMessage(result?.code))
        return
      }
      if (result.status) syncInfo.value = { ...syncInfo.value, ...result.status }
      else await loadSyncInfo()
      if (syncInfo.value.deviceName) syncDeviceNameDraft.value = syncInfo.value.deviceName
      showSuccess(t('同步文件夹已设置'))
    } finally {
      syncBusy.value = false
    }
  }

  function handleSyncFailure(result) {
    if (result?.recoverable) {
      syncForceConfirm.value = { visible: true, code: result.code }
      return
    }
    showError(syncErrorMessage(result?.code))
  }

  function resetSyncConfirm() {
    syncConfirm.value = {
      visible: false,
      applied: [],
      pushed: [],
      conflicts: [],
      remoteDevice: '',
      remoteUpdatedAt: ''
    }
  }

  function resetSyncForceConfirm() {
    syncForceConfirm.value = { visible: false, code: '' }
  }

  async function runSyncNow() {
    if (syncBusy.value) return
    if (!syncInfo.value.configured) {
      showError(t('请先选择共享的同步文件夹'))
      return
    }
    syncBusy.value = true
    try {
      await flush(true)
      const preview = await syncPreview()
      if (!preview?.success) {
        handleSyncFailure(preview)
        return
      }
      const total = (preview.applied?.length || 0) + (preview.pushed?.length || 0)
      if (total === 0 && !preview.conflicts?.length) {
        await loadSyncInfo()
        showSuccess(t('同步完成：已是最新'))
        return
      }
      syncConfirm.value = {
        visible: true,
        applied: preview.applied || [],
        pushed: preview.pushed || [],
        conflicts: preview.conflicts || [],
        remoteDevice: preview.remoteDevice || '',
        remoteUpdatedAt: preview.remoteUpdatedAt || ''
      }
    } finally {
      syncBusy.value = false
    }
  }

  async function executeSync(force) {
    if (syncBusy.value) return
    resetSyncConfirm()
    resetSyncForceConfirm()
    syncBusy.value = true
    try {
      const result = await syncNow(force ? { force: true } : undefined)
      if (!result?.success) {
        handleSyncFailure(result)
        return
      }
      await loadSyncInfo()
      const applied = result.applied?.length || 0
      const pushed = result.pushed?.length || 0
      if (applied === 0 && pushed === 0) {
        showSuccess(t('同步完成：已是最新'))
      } else if (result.conflicts?.length) {
        showSuccess(
          t('同步完成：应用 {applied} 项、推送 {pushed} 项，冲突已按较新修改合并', {
            applied,
            pushed
          })
        )
      } else {
        showSuccess(t('同步完成：应用 {applied} 项、推送 {pushed} 项', { applied, pushed }))
      }
      if (result.backupPath) showSuccess(t('原共享文件已备份'))
      if (applied > 0) {
        await reloadConfig()
        setTimeout(() => window.location.reload(), 600)
      }
    } finally {
      syncBusy.value = false
    }
  }

  async function confirmSyncNow() {
    await executeSync(false)
  }

  async function confirmForceSync() {
    await executeSync(true)
  }

  async function saveSyncDeviceName() {
    if (syncBusy.value) return
    syncBusy.value = true
    try {
      const result = await syncSetDeviceName(syncDeviceNameDraft.value)
      if (!result?.success) {
        showError(syncErrorMessage(result?.code))
        return
      }
      await loadSyncInfo()
      syncDeviceNameDraft.value = syncInfo.value.deviceName || ''
      showSuccess(t('设备名称已保存'))
    } finally {
      syncBusy.value = false
    }
  }

  async function toggleSyncSection(id, enabled) {
    if (syncBusy.value) return
    const disabled = new Set(syncInfo.value.disabledSections || [])
    if (enabled) disabled.delete(id)
    else disabled.add(id)
    const result = await syncSetSections([...disabled])
    if (!result?.success) {
      showError(syncErrorMessage(result?.code))
      return
    }
    await loadSyncInfo()
  }

  async function setSyncAutoSyncEnabled(enabled) {
    if (syncBusy.value) return
    syncBusy.value = true
    try {
      const result = await syncSetAutoSync(Boolean(enabled))
      if (!result?.success) {
        showError(syncErrorMessage(result?.code))
        return
      }
      await loadSyncInfo()
      showSuccess(enabled ? t('已开启自动同步') : t('已关闭自动同步'))
    } finally {
      syncBusy.value = false
    }
  }

  async function saveSyncPassphrase() {
    if (syncBusy.value) return
    syncBusy.value = true
    try {
      const value = syncPassphraseDraft.value
      const result = await syncSetPassphrase(value)
      if (!result?.success) {
        showError(syncErrorMessage(result?.code))
        return
      }
      syncPassphraseDraft.value = ''
      await loadSyncInfo()
      showSuccess(value ? t('同步口令已设置') : t('同步口令已清除'))
    } finally {
      syncBusy.value = false
    }
  }

  async function clearSyncPassphrase() {
    if (syncBusy.value) return
    syncPassphraseDraft.value = ''
    await saveSyncPassphrase()
  }

  async function stopSync() {
    if (syncBusy.value) return
    syncBusy.value = true
    try {
      const result = await syncClear()
      if (!result?.success) {
        showError(syncErrorMessage(result?.code))
        return
      }
      syncInfo.value = { ...defaultSyncInfo(), ...(result.status || {}) }
      syncDeviceNameDraft.value = syncInfo.value.deviceName || ''
      showSuccess(t('已停止跨设备同步'))
    } finally {
      syncBusy.value = false
    }
  }

  const MANAGED_PROFILE_ERROR_MESSAGES = {
    format: '文件格式无效，不是可识别的团队托管配置',
    type: '文件类型不匹配，不是 NToolBox 团队托管配置',
    version: '托管配置版本不受支持，请升级应用后重试',
    settings: '托管配置缺少 settings 字段',
    empty: '托管配置不包含受支持的配置项',
    size: '托管配置过大，无法导入',
    read: '读取托管配置失败',
    url: '请输入以 https:// 开头的托管配置地址（本机地址可用 http://）',
    network: '下载托管配置失败，请检查网络或地址',
    source: '当前托管配置不是从 URL 导入的，无法同步',
    signature: '托管配置签名校验失败，可能已被篡改',
    'signature-key': '托管配置带有签名，但本机未配置可信公钥，无法校验',
    save: '应用托管配置失败'
  }

  const managedProfileInfo = ref<any>({ active: false })
  const managedProfileBusy = ref(false)
  const managedProfileUrl = ref('')
  const managedProfileConfirm = ref<any>({ visible: false, mode: 'apply', raw: '', source: null, profile: null })

  const managedProfileTags = computed(() => {
    const paths = managedProfileInfo.value.paths || []
    return MANAGED_PROFILE_PATHS.filter((info) => paths.includes(info.path)).map((info) => t(info.label))
  })

  const managedProfileSourceLabel = computed(() => {
    const source = managedProfileInfo.value.source
    return source?.value || t('本机文件')
  })

  const managedProfileConfirmMessage = computed(() => {
    const confirm = managedProfileConfirm.value
    if (confirm.mode === 'clear') {
      return t('取消托管后，托管期间被覆盖的设置会恢复为托管前的本机值，托管字段重新可编辑。')
    }
    const profile = confirm.profile
    if (!profile) return ''
    const fields = MANAGED_PROFILE_PATHS.filter((info) => profile.paths.includes(info.path)).map((info) =>
      t(info.label)
    )
    return t('将应用托管配置「{name}」，强制覆盖：{fields}。应用后这些字段以团队配置为准，本机修改会在保存时被覆盖。', {
      name: profile.name,
      fields: fields.join('、')
    })
  })

  function managedProfileErrorMessage(code) {
    return t(MANAGED_PROFILE_ERROR_MESSAGES[code] || '托管配置操作失败')
  }

  async function loadManagedProfileInfo() {
    const info = await managedProfileGet()
    managedProfileInfo.value = info && typeof info === 'object' ? info : { active: false }
    const source = managedProfileInfo.value.source
    if (source?.kind === 'url' && typeof source.value === 'string') managedProfileUrl.value = source.value
  }

  function openManagedProfileConfirm(mode, payload: any = {}) {
    managedProfileConfirm.value = { visible: true, mode, raw: '', source: null, profile: null, ...payload }
  }

  function cancelManagedProfileConfirm() {
    managedProfileConfirm.value = { visible: false, mode: 'apply', raw: '', source: null, profile: null }
  }

  async function pickManagedProfile() {
    if (managedProfileBusy.value) return
    managedProfileBusy.value = true
    try {
      const result = await managedProfilePick()
      if (result?.canceled) return
      if (!result?.success) {
        showError(managedProfileErrorMessage(result?.code))
        return
      }
      openManagedProfileConfirm('apply', { raw: result.raw, source: result.source, profile: result.profile })
    } finally {
      managedProfileBusy.value = false
    }
  }

  async function previewManagedProfileFromUrl() {
    if (managedProfileBusy.value) return
    const url = managedProfileUrl.value.trim()
    if (!/^https?:\/\//i.test(url)) {
      showError(managedProfileErrorMessage('url'))
      return
    }
    managedProfileBusy.value = true
    try {
      const result = await managedProfileFetch(url)
      if (!result?.success) {
        showError(managedProfileErrorMessage(result?.code))
        return
      }
      openManagedProfileConfirm('apply', { raw: result.raw, source: result.source, profile: result.profile })
    } finally {
      managedProfileBusy.value = false
    }
  }

  async function confirmManagedProfileAction() {
    const confirm = managedProfileConfirm.value
    if (managedProfileBusy.value) return
    managedProfileConfirm.value = { visible: false, mode: 'apply', raw: '', source: null, profile: null }
    managedProfileBusy.value = true
    try {
      await flush(true)
      const result =
        confirm.mode === 'clear'
          ? await managedProfileClear()
          : await managedProfileApply(confirm.raw, confirm.source ? { ...confirm.source } : null)
      if (!result?.success) {
        showError(managedProfileErrorMessage(result?.code))
        return
      }
      await reloadConfig()
      showSuccess(confirm.mode === 'clear' ? t('已取消团队托管配置') : t('团队托管配置已应用'))
      setTimeout(() => window.location.reload(), 600)
    } finally {
      managedProfileBusy.value = false
    }
  }

  function requestClearManagedProfile() {
    if (managedProfileBusy.value) return
    openManagedProfileConfirm('clear')
  }

  async function refreshManagedProfile() {
    if (managedProfileBusy.value) return
    managedProfileBusy.value = true
    try {
      await flush(true)
      const result = await managedProfileRefresh()
      if (!result?.success) {
        showError(managedProfileErrorMessage(result?.code))
        return
      }
      await reloadConfig()
      showSuccess(t('团队托管配置已同步'))
      setTimeout(() => window.location.reload(), 600)
    } finally {
      managedProfileBusy.value = false
    }
  }

  return {
    loadManagedProfileInfo,
    loadSyncInfo,
    managedProfileBusy,
    managedProfileConfirm,
    managedProfileConfirmMessage,
    managedProfileInfo,
    managedProfileSourceLabel,
    managedProfileTags,
    managedProfileUrl,
    pickManagedProfile,
    pickSyncDirectory,
    previewManagedProfileFromUrl,
    refreshManagedProfile,
    requestClearManagedProfile,
    runSyncNow,
    syncBusy,
    syncConfirm,
    syncConfirmMessage,
    syncDeviceNameDraft,
    syncForceConfirm,
    syncForceMessage,
    syncInfo,
    syncPassphraseDraft,
    syncRemoteHint,
    syncSectionItems,
    toggleSyncSection,
    saveSyncDeviceName,
    saveSyncPassphrase,
    clearSyncPassphrase,
    setSyncAutoSyncEnabled,
    stopSync,
    confirmSyncNow,
    confirmForceSync,
    cancelSyncConfirm: resetSyncConfirm,
    cancelSyncForceConfirm: resetSyncForceConfirm,
    cancelManagedProfileConfirm,
    confirmManagedProfileAction
  }
}
