import { onMounted, onUnmounted } from 'vue'
import { storeToRefs } from 'pinia'
import { useConfigStore } from '@/stores/config'

export function useConfig() {
  const store = useConfigStore()
  const { config, loading, error } = storeToRefs(store)

  onMounted(() => store.retain())
  onUnmounted(() => store.release())

  return {
    config,
    loading,
    error,
    reload: store.loadConfig
  }
}
