import { storeToRefs } from 'pinia'
import { useToastStore } from '@/stores/toast'

export function useToast() {
  const store = useToastStore()
  const { visible, message, type } = storeToRefs(store)
  return {
    toastVisible: visible,
    toastMessage: message,
    toastType: type,
    showToast: store.showToast,
    hideToast: store.hideToast,
    showSuccess: store.showSuccess,
    showError: store.showError,
    showWarning: store.showWarning,
    showInfo: store.showInfo,
    showLoading: store.showLoading,
    getIcon: store.getIcon
  }
}
