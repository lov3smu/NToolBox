import { describe, expect, it, vi } from 'vitest'
import { IPC_EVENTS } from '../../shared/ipc'
import { PLUGIN_DEVELOPMENT_HELP_PATH } from '../../shared/help'

const captured = vi.hoisted(() => ({ template: [] as any[] }))

vi.mock('electron', () => ({
  BrowserWindow: { getFocusedWindow: vi.fn(), fromWebContents: vi.fn() },
  Menu: {
    buildFromTemplate: vi.fn((template) => {
      captured.template = template
      return {}
    }),
    setApplicationMenu: vi.fn()
  },
  app: { name: 'NToolBox', quit: vi.fn() }
}))
vi.mock('../utils', () => ({ log: { info: vi.fn(), warn: vi.fn() } }))
vi.mock('../services/config', () => ({ getConfig: () => ({ app: { shortcuts: {} } }) }))
vi.mock('./tray', () => ({ destroyTray: vi.fn() }))
vi.mock('../windows', () => ({ toggleDevTools: vi.fn() }))
vi.mock('../services/i18n', () => ({ t: (key: string) => key }))

import { createAppMenu } from './menu'

describe('application menu', () => {
  it('opens the plugin development guide from the native Help menu', () => {
    const mainWindow = {
      isDestroyed: () => false,
      setMenuBarVisibility: vi.fn(),
      show: vi.fn(),
      webContents: { send: vi.fn() }
    }
    createAppMenu(mainWindow, vi.fn(), vi.fn())

    const helpMenu = captured.template.find((item) => item.label === '帮助')
    const guideItem = helpMenu?.submenu?.find((item) => item.label === '插件开发说明')
    expect(guideItem?.click).toBeTypeOf('function')

    guideItem.click()
    expect(mainWindow.show).toHaveBeenCalled()
    expect(mainWindow.webContents.send).toHaveBeenCalledWith(IPC_EVENTS.navigateTo, PLUGIN_DEVELOPMENT_HELP_PATH)
  })
})
