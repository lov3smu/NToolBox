export interface SettingsQuitCoordinatorOptions {
  hasSettingsWindow: () => boolean
  requestClose: () => void
  resumeQuit: () => void
}

export interface SettingsQuitCoordinator {
  beforeQuit(): boolean
  settingsWindowClosed(): void
}

/**
 * Holds the initial app.quit() until an open settings window has completed its
 * renderer-side flush. The resumed app.quit() runs after the window has closed.
 */
export function createSettingsQuitCoordinator({
  hasSettingsWindow,
  requestClose,
  resumeQuit
}: SettingsQuitCoordinatorOptions): SettingsQuitCoordinator {
  let waiting = false

  return {
    beforeQuit() {
      if (!hasSettingsWindow()) return false
      if (!waiting) {
        waiting = true
        requestClose()
      }
      return true
    },
    settingsWindowClosed() {
      if (!waiting) return
      waiting = false
      resumeQuit()
    }
  }
}
