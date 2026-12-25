import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  fromWebContents: vi.fn(),
  getMainWindow: vi.fn(),
  getSettingsWindow: vi.fn()
}))

vi.mock('electron', () => ({ BrowserWindow: { fromWebContents: mocks.fromWebContents } }))
vi.mock('../../windows', () => ({
  getMainWindow: mocks.getMainWindow,
  getSettingsWindow: mocks.getSettingsWindow
}))

import { getDialogParentWindow } from './common'

function windowStub(destroyed = false) {
  return { isDestroyed: () => destroyed }
}

describe('getDialogParentWindow', () => {
  it('prefers the window that invoked the IPC call', () => {
    const sender = windowStub()
    const main = windowStub()
    mocks.fromWebContents.mockReturnValue(sender)
    mocks.getMainWindow.mockReturnValue(main)
    expect(getDialogParentWindow({ sender: {} })).toBe(sender)
  })

  it('falls back to the main window, then the settings window', () => {
    const main = windowStub()
    mocks.fromWebContents.mockReturnValue(null)
    mocks.getMainWindow.mockReturnValue(main)
    expect(getDialogParentWindow({ sender: {} })).toBe(main)

    const settings = windowStub()
    mocks.getMainWindow.mockReturnValue(windowStub(true))
    mocks.getSettingsWindow.mockReturnValue(settings)
    expect(getDialogParentWindow({ sender: {} })).toBe(settings)

    mocks.getSettingsWindow.mockReturnValue(windowStub(true))
    expect(getDialogParentWindow(null)).toBeUndefined()
  })
})
