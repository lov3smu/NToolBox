import { ref } from 'vue'

const toastVisible = ref(false)
const toastMessage = ref('')
const toastType = ref('success')

const TOAST_QUEUE_LIMIT = 5
const toastQueue: any[] = []

let toastTimer = null

function clearToastTimer() {
  if (toastTimer) {
    clearTimeout(toastTimer)
    toastTimer = null
  }
}

function showNextToast() {
  clearToastTimer()
  const next = toastQueue.shift()
  if (next) {
    displayToast(next)
    return
  }
  toastVisible.value = false
}

function displayToast(item) {
  clearToastTimer()
  toastMessage.value = item.message
  toastType.value = item.type
  toastVisible.value = true
  if (item.duration > 0) {
    toastTimer = setTimeout(showNextToast, item.duration)
  }
}

function enqueueToast(item) {
  if (toastVisible.value && toastType.value === 'loading') {
    displayToast(item)
    return
  }
  if (toastVisible.value && toastMessage.value === item.message && toastType.value === item.type) {
    displayToast(item)
    return
  }
  if (!toastVisible.value && toastQueue.length === 0) {
    displayToast(item)
    return
  }
  if (toastQueue.length >= TOAST_QUEUE_LIMIT) toastQueue.shift()
  toastQueue.push(item)
}

export function useToast() {
  function showToast(message, type = 'success', duration = 2000) {
    if (!message) return
    enqueueToast({ message: String(message), type, duration })
  }

  function hideToast() {
    clearToastTimer()
    toastQueue.length = 0
    toastVisible.value = false
  }

  function showSuccess(message, duration = 2000) {
    showToast(message, 'success', duration)
  }

  function showError(message, duration = 3000) {
    showToast(message, 'error', duration)
  }

  function showWarning(message, duration = 2500) {
    showToast(message, 'warning', duration)
  }

  function showInfo(message, duration = 2500) {
    showToast(message, 'info', duration)
  }

  function showLoading(message, duration = 0) {
    showToast(message, 'loading', duration)
  }

  function getIcon() {
    switch (toastType.value) {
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
    toastVisible,
    toastMessage,
    toastType,
    showToast,
    hideToast,
    showSuccess,
    showError,
    showWarning,
    showInfo,
    showLoading,
    getIcon
  }
}
