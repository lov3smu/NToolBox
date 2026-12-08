import { ref } from 'vue'
import { defineStore } from 'pinia'

const TOAST_QUEUE_LIMIT = 5

let toastTimer: ReturnType<typeof setTimeout> | null = null
const toastQueue: any[] = []

function clearToastTimer() {
  if (toastTimer) {
    clearTimeout(toastTimer)
    toastTimer = null
  }
}

export const useToastStore = defineStore('toast', () => {
  const visible = ref(false)
  const message = ref('')
  const type = ref('success')

  function showNextToast() {
    clearToastTimer()
    const next = toastQueue.shift()
    if (next) {
      displayToast(next)
      return
    }
    visible.value = false
  }

  function displayToast(item) {
    clearToastTimer()
    message.value = item.message
    type.value = item.type
    visible.value = true
    if (item.duration > 0) {
      toastTimer = setTimeout(showNextToast, item.duration)
    }
  }

  function enqueueToast(item) {
    if (visible.value && type.value === 'loading') {
      displayToast(item)
      return
    }
    if (visible.value && message.value === item.message && type.value === item.type) {
      displayToast(item)
      return
    }
    if (!visible.value && toastQueue.length === 0) {
      displayToast(item)
      return
    }
    if (toastQueue.length >= TOAST_QUEUE_LIMIT) toastQueue.shift()
    toastQueue.push(item)
  }

  function showToast(messageText, toastType = 'success', duration = 2000) {
    if (!messageText) return
    enqueueToast({ message: String(messageText), type: toastType, duration })
  }

  function hideToast() {
    clearToastTimer()
    toastQueue.length = 0
    visible.value = false
  }

  function showSuccess(messageText, duration = 2000) {
    showToast(messageText, 'success', duration)
  }

  function showError(messageText, duration = 3000) {
    showToast(messageText, 'error', duration)
  }

  function showWarning(messageText, duration = 2500) {
    showToast(messageText, 'warning', duration)
  }

  function showInfo(messageText, duration = 2500) {
    showToast(messageText, 'info', duration)
  }

  function showLoading(messageText, duration = 0) {
    showToast(messageText, 'loading', duration)
  }

  function getIcon() {
    switch (type.value) {
      case 'error':
        return '✗'
      case 'warning':
        return '⚠'
      case 'info':
        return 'ℹ'
      case 'loading':
        return ''
      default:
        return '✓'
    }
  }

  return {
    visible,
    message,
    type,
    showToast,
    hideToast,
    showSuccess,
    showError,
    showWarning,
    showInfo,
    showLoading,
    getIcon
  }
})
