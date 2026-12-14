import { describe, expect, it, vi } from 'vitest'
import { createSettingsQuitCoordinator } from './settingsQuitCoordinator'

function createHarness() {
  let windowOpen = true
  const requestClose = vi.fn()
  const resumeQuit = vi.fn()
  const coordinator = createSettingsQuitCoordinator({
    hasSettingsWindow: () => windowOpen,
    requestClose,
    resumeQuit
  })
  return {
    coordinator,
    requestClose,
    resumeQuit,
    closeWindow: () => {
      windowOpen = false
    }
  }
}

describe('createSettingsQuitCoordinator', () => {
  it('lets quit proceed immediately when no settings window is open', () => {
    const requestClose = vi.fn()
    const coordinator = createSettingsQuitCoordinator({
      hasSettingsWindow: () => false,
      requestClose,
      resumeQuit: vi.fn()
    })

    expect(coordinator.beforeQuit()).toBe(false)
    expect(requestClose).not.toHaveBeenCalled()
  })

  it('prevents repeated before-quit signals while requesting the flush only once', () => {
    const harness = createHarness()

    expect(harness.coordinator.beforeQuit()).toBe(true)
    expect(harness.coordinator.beforeQuit()).toBe(true)
    expect(harness.requestClose).toHaveBeenCalledTimes(1)
    expect(harness.resumeQuit).not.toHaveBeenCalled()
  })

  it('resumes quit once after the settings window closes and then lets quit proceed', () => {
    const harness = createHarness()
    expect(harness.coordinator.beforeQuit()).toBe(true)

    harness.coordinator.settingsWindowClosed()
    expect(harness.resumeQuit).toHaveBeenCalledTimes(1)

    harness.closeWindow()
    expect(harness.coordinator.beforeQuit()).toBe(false)
    harness.coordinator.settingsWindowClosed()
    expect(harness.resumeQuit).toHaveBeenCalledTimes(1)
  })

  it('does not resume quit when a settings window closes without a pending quit', () => {
    const harness = createHarness()
    harness.coordinator.settingsWindowClosed()
    expect(harness.resumeQuit).not.toHaveBeenCalled()
  })
})
