import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSettingsCloseGuard } from './settingsCloseGuard'

function createHarness(options: Partial<Parameters<typeof createSettingsCloseGuard>[0]> = {}) {
  const sendRequest = vi.fn()
  const closeWindow = vi.fn()
  const guard = createSettingsCloseGuard({
    isMac: true,
    isQuitting: () => false,
    sendRequest,
    closeWindow,
    timeoutMs: 1000,
    ...options
  })
  return { guard, sendRequest, closeWindow }
}

function closeEvent() {
  return { preventDefault: vi.fn() }
}

describe('createSettingsCloseGuard', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it('intercepts repeated native closes on macOS, sends one request, and closes after the fallback timeout', () => {
    const { guard, sendRequest, closeWindow } = createHarness()
    const first = closeEvent()
    const second = closeEvent()

    expect(guard.handleClose(first)).toBe(true)
    expect(first.preventDefault).toHaveBeenCalledTimes(1)
    expect(sendRequest).toHaveBeenCalledTimes(1)

    expect(guard.handleClose(second)).toBe(true)
    expect(second.preventDefault).toHaveBeenCalledTimes(1)
    expect(sendRequest).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(999)
    expect(closeWindow).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(closeWindow).toHaveBeenCalledTimes(1)

    const afterTimeout = closeEvent()
    expect(guard.handleClose(afterTimeout)).toBe(false)
    expect(afterTimeout.preventDefault).not.toHaveBeenCalled()
  })

  it('lets the next close through after the renderer confirms', () => {
    const { guard, sendRequest } = createHarness()
    guard.allowNextClose()
    const event = closeEvent()

    expect(guard.handleClose(event)).toBe(false)
    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(sendRequest).not.toHaveBeenCalled()
  })

  it('allows closes without interception when not on macOS or while quitting', () => {
    const onOtherPlatform = createHarness({ isMac: false })
    const otherPlatformEvent = closeEvent()
    expect(onOtherPlatform.guard.handleClose(otherPlatformEvent)).toBe(false)
    expect(otherPlatformEvent.preventDefault).not.toHaveBeenCalled()
    expect(onOtherPlatform.sendRequest).not.toHaveBeenCalled()

    const whileQuitting = createHarness({ isQuitting: () => true })
    const quittingEvent = closeEvent()
    expect(whileQuitting.guard.handleClose(quittingEvent)).toBe(false)
    expect(quittingEvent.preventDefault).not.toHaveBeenCalled()
    expect(whileQuitting.sendRequest).not.toHaveBeenCalled()
  })

  it('requests a renderer flush through requestClose on every platform', () => {
    const { guard, sendRequest, closeWindow } = createHarness({ isMac: false })

    guard.requestClose()
    guard.requestClose()
    expect(sendRequest).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(1000)
    expect(closeWindow).toHaveBeenCalledTimes(1)
    const afterTimeout = closeEvent()
    expect(guard.handleClose(afterTimeout)).toBe(false)
  })

  it('protects a pending request while quitting until the renderer confirms', () => {
    const { guard, sendRequest } = createHarness({ isQuitting: () => true })
    guard.requestClose()

    const closing = closeEvent()
    expect(guard.handleClose(closing)).toBe(true)
    expect(closing.preventDefault).toHaveBeenCalledTimes(1)
    expect(sendRequest).toHaveBeenCalledTimes(1)

    guard.allowNextClose()
    const confirmed = closeEvent()
    expect(guard.handleClose(confirmed)).toBe(false)
    expect(confirmed.preventDefault).not.toHaveBeenCalled()
  })

  it('clears a pending request and fallback timer on reset', () => {
    const { guard, closeWindow } = createHarness()
    expect(guard.handleClose(closeEvent())).toBe(true)

    guard.reset()
    vi.advanceTimersByTime(1000)

    expect(closeWindow).not.toHaveBeenCalled()
    const afterReset = closeEvent()
    expect(guard.handleClose(afterReset)).toBe(true)
  })
})
