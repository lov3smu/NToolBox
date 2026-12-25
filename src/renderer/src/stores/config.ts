import { ref } from 'vue'
import { defineStore } from 'pinia'
import { getConfig, onConfigChanged } from '@/ipc'
import { setDisabledToolModules } from '@/composables/toolModuleState'

export const useConfigStore = defineStore('config', () => {
  const config = ref(null)
  const loading = ref(true)
  const error = ref(null)

  let removeConfigListener: (() => void) | null = null
  let subscribers = 0

  async function loadConfig() {
    loading.value = true
    error.value = null
    try {
      config.value = await getConfig()
      setDisabledToolModules(config.value?.app?.disabled_modules)
    } catch (e: any) {
      error.value = e?.message || String(e)
    } finally {
      loading.value = false
    }
  }

  function retain() {
    subscribers += 1
    if (subscribers > 1) return
    removeConfigListener = onConfigChanged(loadConfig)
    void loadConfig()
  }

  function release() {
    subscribers = Math.max(0, subscribers - 1)
    if (subscribers > 0) return
    removeConfigListener?.()
    removeConfigListener = null
  }

  return { config, loading, error, loadConfig, retain, release }
})
