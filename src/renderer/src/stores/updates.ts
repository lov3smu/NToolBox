import { onScopeDispose, ref } from 'vue'
import { defineStore } from 'pinia'
import { t } from '@/i18n'
import {
  cancelUpdateDownload,
  checkForUpdates,
  downloadUpdate,
  getPackageInfo,
  getUpdateReleases,
  installUpdate,
  onUpdateState,
  openExternal,
  skipUpdateVersion
} from '@/ipc'

export const UPDATE_RELEASE_URL = 'https://github.com/lov3smu/NToolBox/releases/latest'

let versionLoaded = false
let historyRequested = false

export const useUpdateCenterStore = defineStore('update-center', () => {
  const visible = ref(false)
  const phase = ref('idle')
  const appName = ref('NToolBox')
  const currentVersion = ref('')
  const latestVersion = ref('')
  const releaseNotes = ref('')
  const releaseDate = ref('')
  const progress = ref(null)
  const error = ref('')
  const manual = ref(false)
  const history = ref<any[]>([])
  const historyLoading = ref(false)
  const historyError = ref('')
  let subscribed = false
  let removeUpdateStateListener = null

  function applyState(payload) {
    if (!payload || typeof payload !== 'object') return
    if (payload.open) {
      visible.value = true
      void loadUpdateReleases()
    }
    if (payload.phase !== undefined) phase.value = payload.phase
    if (payload.currentVersion !== undefined) currentVersion.value = payload.currentVersion
    if (payload.latestVersion !== undefined) latestVersion.value = payload.latestVersion
    if (payload.releaseNotes !== undefined) releaseNotes.value = payload.releaseNotes
    if (payload.releaseDate !== undefined) releaseDate.value = payload.releaseDate
    if (payload.error !== undefined) error.value = payload.error
    if (payload.manual !== undefined) manual.value = Boolean(payload.manual)
    if ('progress' in payload) progress.value = payload.progress ?? null
  }

  function ensureSubscribed() {
    if (subscribed) return
    subscribed = true
    const remove = onUpdateState(applyState)
    removeUpdateStateListener = typeof remove === 'function' ? remove : null
  }

  function releaseSubscription() {
    if (!subscribed) return
    subscribed = false
    const remove = removeUpdateStateListener
    removeUpdateStateListener = null
    if (typeof remove === 'function') remove()
  }

  onScopeDispose(releaseSubscription)

  async function loadCurrentVersion() {
    if (versionLoaded) return
    versionLoaded = true
    const info = await getPackageInfo()
    if (info?.name) appName.value = info.name
    if (info?.version && !currentVersion.value) currentVersion.value = info.version
  }

  async function loadUpdateReleases(force = false) {
    if (historyLoading.value) return
    if (historyRequested && !force) return
    historyRequested = true
    historyLoading.value = true
    historyError.value = ''

    const result = await getUpdateReleases()
    historyLoading.value = false

    if (result?.success) {
      history.value = Array.isArray(result.releases) ? result.releases : []
    } else {
      historyRequested = false
      historyError.value = result?.error || t('获取历史版本失败')
    }
  }

  async function openUpdateCenter() {
    ensureSubscribed()
    void loadCurrentVersion()
    visible.value = true
    void loadUpdateReleases()

    if (['downloading', 'downloaded', 'installing'].includes(phase.value)) return

    phase.value = 'checking'
    error.value = ''
    progress.value = null

    const result = await checkForUpdates(true)
    if (result?.status === 'dev-environment' && phase.value === 'checking') {
      phase.value = 'dev-environment'
    }
  }

  function closeUpdateCenter() {
    visible.value = false
  }

  function initialize() {
    ensureSubscribed()
    void loadCurrentVersion()
  }

  async function startUpdateDownload() {
    await downloadUpdate()
  }

  async function skipUpdateAndClose() {
    const result = await skipUpdateVersion(latestVersion.value)
    if (result?.success) {
      phase.value = 'idle'
      progress.value = null
      error.value = ''
      closeUpdateCenter()
    }
    return result
  }

  async function cancelUpdateDownloadNow() {
    await cancelUpdateDownload()
  }

  async function installUpdateNow() {
    await installUpdate()
  }

  async function openUpdateReleasePage() {
    await openExternal(UPDATE_RELEASE_URL)
  }

  return {
    visible,
    phase,
    appName,
    currentVersion,
    latestVersion,
    releaseNotes,
    releaseDate,
    progress,
    error,
    manual,
    history,
    historyLoading,
    historyError,
    initialize,
    loadUpdateReleases,
    openUpdateCenter,
    closeUpdateCenter,
    startUpdateDownload,
    skipUpdateAndClose,
    cancelUpdateDownloadNow,
    installUpdateNow,
    openUpdateReleasePage
  }
})
