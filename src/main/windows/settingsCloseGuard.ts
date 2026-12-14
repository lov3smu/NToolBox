export interface SettingsCloseEvent {
  preventDefault(): void
}

export interface SettingsCloseGuardOptions {
  isMac: boolean
  isQuitting: () => boolean
  sendRequest: () => void
  closeWindow: () => void
  timeoutMs?: number
}

export interface SettingsCloseGuard {
  handleClose(_event: SettingsCloseEvent): boolean
  requestClose(): void
  allowNextClose(): void
  reset(): void
}

export function createSettingsCloseGuard({
  isMac,
  isQuitting,
  sendRequest,
  closeWindow,
  timeoutMs = 3000
}: SettingsCloseGuardOptions): SettingsCloseGuard {
  let allowNext = false
  let pending = false
  let timer: ReturnType<typeof setTimeout> | null = null

  function clearTimer() {
    if (!timer) return
    clearTimeout(timer)
    timer = null
  }

  function allowNextClose() {
    clearTimer()
    pending = false
    allowNext = true
  }

  function reset() {
    clearTimer()
    pending = false
    allowNext = false
  }

  function startRequest() {
    pending = true
    timer = setTimeout(() => {
      timer = null
      if (!pending) return
      pending = false
      allowNext = true
      closeWindow()
    }, timeoutMs)
    ;(timer as any).unref?.()
    sendRequest()
  }

  function handleClose(event: SettingsCloseEvent): boolean {
    if (allowNext) {
      allowNext = false
      return false
    }
    if (pending) {
      event.preventDefault()
      return true
    }
    if (!isMac || isQuitting()) return false

    event.preventDefault()
    startRequest()
    return true
  }

  function requestClose() {
    if (!pending) startRequest()
  }

  return { handleClose, requestClose, allowNextClose, reset }
}
