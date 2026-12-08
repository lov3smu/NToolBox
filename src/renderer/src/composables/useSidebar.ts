import { storeToRefs } from 'pinia'
import { useAppStore } from '@/stores/app'

export function useSidebar() {
  const store = useAppStore()
  const { collapsed } = storeToRefs(store)
  return {
    collapsed,
    toggleSidebar: store.toggleSidebar
  }
}
