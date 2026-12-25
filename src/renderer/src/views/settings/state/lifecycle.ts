import { onMounted, onUnmounted } from 'vue'
import { syncBackgroundImage } from '@/utils/background'
import { loadSettingsConfig } from './configLoader'

type SettingsLifecycleFlush = (_immediate?: boolean, _kind?: string) => Promise<boolean>
type SettingsLifecycleKind = () => string

interface SettingsLifecycleIo {
  lastAutoStart: boolean | null
  lastChatModelState: string
}

export function createSettingsLifecycle() {
  const io: SettingsLifecycleIo = { lastAutoStart: null, lastChatModelState: '' }
  let flushImplementation: SettingsLifecycleFlush | null = null
  let kindImplementation: SettingsLifecycleKind | null = null

  function flush(immediate = false, kind?: string) {
    if (!flushImplementation) return Promise.resolve(true)
    return flushImplementation(immediate, kind)
  }

  function getKind() {
    return kindImplementation ? kindImplementation() : ''
  }

  function start({
    platform,
    showError,
    preferencesState,
    appearanceState,
    providerState,
    syncState,
    navigationState,
    autoSaveState
  }) {
    flushImplementation = autoSaveState.flushAutoSave
    kindImplementation = autoSaveState.autoSaveKind

    onMounted(async () => {
      platform.value = navigator.platform.toLowerCase()
      await loadSettingsConfig({
        ...preferencesState,
        ...appearanceState,
        ...providerState,
        initTabFromQuery: navigationState.initTabFromQuery,
        showError,
        loadManagedProfileInfo: syncState.loadManagedProfileInfo,
        loadSyncInfo: syncState.loadSyncInfo,
        refreshAiBudgetStatus: autoSaveState.refreshAiBudgetStatus,
        syncBackgroundImage,
        initModelConfigs: providerState.initModelConfigs,
        seedAutoSaveStates: autoSaveState.seedAutoSaveStates,
        markAutoSaveReady: autoSaveState.markAutoSaveReady,
        autoSaveIo: io,
        AUTO_SAVE_KINDS: autoSaveState.AUTO_SAVE_KINDS
      })
    })

    onUnmounted(() => {
      autoSaveState.disposeExternalConfigWatch?.()
      autoSaveState.disposeSettingsCloseListener?.()
      navigationState.dispose()
      void flush(false, autoSaveState.autoSaveKind())
    })
  }

  return { io, flush, getKind, start }
}
