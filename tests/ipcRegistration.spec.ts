import { describe, it, expect, vi, beforeEach } from 'vitest'
import { IPC_CHANNELS } from '../src/shared/ipc'

vi.mock('electron', () => ({
  app: { isPackaged: false, getPath: vi.fn(() => '/tmp') },
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
  BrowserWindow: { fromWebContents: vi.fn() },
  dialog: {
    showOpenDialog: vi.fn(),
    showSaveDialog: vi.fn(),
    showMessageBox: vi.fn(),
    showErrorBox: vi.fn()
  },
  clipboard: { writeText: vi.fn(), write: vi.fn() },
  shell: { openExternal: vi.fn() }
}))

vi.mock('../src/main/utils/index', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  getProjectRoot: () => process.cwd()
}))

vi.mock('../src/main/utils/sanitize', () => ({
  isPathWithinBase: vi.fn(async () => true)
}))

vi.mock('../src/main/services/config', () => ({
  getConfig: vi.fn(() => ({ sql_generator: { base_path: '/tmp/scripts' } })),
  getPublicConfig: vi.fn(() => ({ sql_generator: { base_path: '/tmp/scripts' } })),
  saveConfig: vi.fn(async () => true),
  patchConfig: vi.fn(async () => true),
  loadConfig: vi.fn(async () => ({}))
}))

vi.mock('../src/main/services/templates/sqlScriptFile', () => ({
  generateSQLFile: vi.fn(async () => ({}))
}))

vi.mock('../src/main/services/fileOpener', () => ({
  openFile: vi.fn(),
  openFolder: vi.fn()
}))

vi.mock('../src/main/services/autostart', () => ({
  setAutoStart: vi.fn(),
  getAutoStart: vi.fn()
}))

vi.mock('../src/main/services/updater', () => ({
  checkForUpdates: vi.fn(),
  startAutoUpdateCheck: vi.fn(),
  getUpdateReleases: vi.fn(async () => ({ success: true, releases: [] })),
  downloadUpdate: vi.fn(),
  cancelUpdateDownload: vi.fn(),
  installUpdate: vi.fn()
}))

vi.mock('../src/main/services/agent/chat', () => ({
  chat: vi.fn(async () => ({ success: true })),
  chatStream: vi.fn(async () => ({ success: true })),
  validateApiKey: vi.fn(),
  getAvailableProviders: vi.fn(() => []),
  getProviderModels: vi.fn(() => [])
}))

vi.mock('../src/main/services/extensions/skills', () => ({
  initSkills: vi.fn(),
  getSkills: vi.fn(() => []),
  getSkill: vi.fn(),
  executeSkill: vi.fn(),
  installSkill: vi.fn(),
  uninstallSkill: vi.fn(),
  getSkillToolDefinitions: vi.fn(() => []),
  getMarketSkills: vi.fn(async () => []),
  installMarketSkill: vi.fn(),
  getUserSkillsDirectory: vi.fn(() => '/tmp/skills')
}))

vi.mock('../src/main/services/database/index', () => ({
  testConnection: vi.fn(),
  createConnection: vi.fn(),
  closeConnection: vi.fn(),
  closeAllConnections: vi.fn(),
  executeQuery: vi.fn(),
  queryDatabases: vi.fn(),
  queryTables: vi.fn(),
  getTableStructure: vi.fn(),
  getActiveConnections: vi.fn(() => []),
  isConnectionActive: vi.fn(() => false),
  beginTransaction: vi.fn(),
  commitTransaction: vi.fn(),
  rollbackTransaction: vi.fn(),
  queryObjects: vi.fn(),
  getObjectDefinition: vi.fn(),
  queryUsers: vi.fn()
}))

vi.mock('../src/main/windows/index', () => ({
  allowSettingsWindowClose: vi.fn(),
  getMainWindow: vi.fn(() => null),
  getSettingsWindow: vi.fn(() => null),
  createSettingsWindow: vi.fn()
}))

vi.mock('../src/main/ui/index', () => ({
  createAppMenu: vi.fn()
}))

import { ipcMain, BrowserWindow } from 'electron'
import { setupIPCHandlers } from '../src/main/ipc/index'
import { allowSettingsWindowClose, getMainWindow, getSettingsWindow } from '../src/main/windows/index'
import { getPublicConfig } from '../src/main/services/config'
import { chat } from '../src/main/services/agent/chat'
import { applyModuleStates } from '../src/main/ipc/moduleRuntime'

function getHandler(channel) {
  const entry = ipcMain.handle.mock.calls.find(([registered]) => registered === channel)
  expect(entry, channel).toBeTruthy()
  return entry[1]
}

function trustedEvent(extra = {}) {
  return {
    senderFrame: { url: 'file:///tmp/ntoolbox/out/renderer/index.html' },
    ...extra
  }
}

describe('IPC startup smoke test', () => {
  setupIPCHandlers()

  beforeEach(() => {
    vi.mocked(getMainWindow).mockReturnValue(null)
    vi.mocked(getSettingsWindow).mockReturnValue(null)
    vi.mocked(allowSettingsWindowClose).mockClear()
  })

  it('registers exactly the channels declared in the contract', () => {
    const registered = ipcMain.handle.mock.calls.map(([channel]) => channel)
    expect(registered.length).toBe(new Set(registered).size)
    expect(new Set(registered)).toEqual(new Set(Object.values(IPC_CHANNELS)))
  })

  it('wraps successful responses in the unified envelope', async () => {
    getPublicConfig.mockReturnValueOnce({ app: { base_path: '/tmp/custom' } })
    const result: any = await getHandler(IPC_CHANNELS.getConfig)(trustedEvent())
    expect(result).toEqual({ __ipc: true, ok: true, data: { app: { base_path: '/tmp/custom' } } })
  })

  it('converts thrown errors into a logged failure envelope', async () => {
    chat.mockRejectedValueOnce(new Error('provider unavailable'))
    const result: any = await getHandler(IPC_CHANNELS.chat)(trustedEvent(), [{ role: 'user', content: 'hi' }], {})
    expect(result).toEqual({ __ipc: true, ok: false, error: 'provider unavailable' })
  })

  it('routes window controls to the sender window', async () => {
    const win = {
      isDestroyed: () => false,
      isMaximized: vi.fn(() => false),
      maximize: vi.fn(),
      unmaximize: vi.fn(),
      minimize: vi.fn(),
      close: vi.fn()
    }
    BrowserWindow.fromWebContents.mockReturnValue(win)
    const event = trustedEvent({ sender: {} })

    const minimize = await getHandler(IPC_CHANNELS.windowMinimize)(event)
    expect(minimize).toEqual({ __ipc: true, ok: true, data: true })
    expect(win.minimize).toHaveBeenCalled()

    const maximize = await getHandler(IPC_CHANNELS.windowToggleMaximize)(event)
    expect(maximize).toEqual({ __ipc: true, ok: true, data: false })
    expect(win.maximize).toHaveBeenCalled()

    win.isMaximized.mockReturnValue(true)
    await getHandler(IPC_CHANNELS.windowToggleMaximize)(event)
    expect(win.unmaximize).toHaveBeenCalled()

    const isMaximized = await getHandler(IPC_CHANNELS.windowIsMaximized)(event)
    expect(isMaximized).toEqual({ __ipc: true, ok: true, data: true })

    const close = await getHandler(IPC_CHANNELS.windowClose)(event)
    expect(close).toEqual({ __ipc: true, ok: true, data: true })
    expect(win.close).toHaveBeenCalled()
  })

  it('returns to the main window and closes the settings window', async () => {
    const mainWindow = {
      isDestroyed: () => false,
      isMinimized: () => true,
      restore: vi.fn(),
      isVisible: () => false,
      show: vi.fn(),
      focus: vi.fn()
    }
    const settingsWindow = { isDestroyed: () => false, close: vi.fn() }
    getMainWindow.mockReturnValue(mainWindow)
    getSettingsWindow.mockReturnValue(settingsWindow)

    const result: any = await getHandler(IPC_CHANNELS.returnToApp)(trustedEvent())
    expect(result).toEqual({ __ipc: true, ok: true, data: true })
    expect(mainWindow.restore).toHaveBeenCalled()
    expect(mainWindow.show).toHaveBeenCalled()
    expect(mainWindow.focus).toHaveBeenCalled()
    expect(allowSettingsWindowClose).toHaveBeenCalledTimes(1)
    expect(settingsWindow.close).toHaveBeenCalled()
  })

  it('allows the settings close handshake before closing a settings window via windowClose', async () => {
    const settingsWindow = {
      isDestroyed: () => false,
      close: vi.fn()
    }
    BrowserWindow.fromWebContents.mockReturnValue(settingsWindow)
    getSettingsWindow.mockReturnValue(settingsWindow)

    const result: any = await getHandler(IPC_CHANNELS.windowClose)(trustedEvent({ sender: {} }))

    expect(result).toEqual({ __ipc: true, ok: true, data: true })
    expect(allowSettingsWindowClose).toHaveBeenCalledTimes(1)
    expect(settingsWindow.close).toHaveBeenCalledTimes(1)
  })

  it('returns the main window home when settings is rendered inside it', async () => {
    const webContents = { send: vi.fn() }
    const mainWindow = {
      isDestroyed: () => false,
      isMinimized: () => false,
      isVisible: () => true,
      focus: vi.fn(),
      webContents
    }
    getMainWindow.mockReturnValue(mainWindow)
    getSettingsWindow.mockReturnValue(null)

    const result: any = await getHandler(IPC_CHANNELS.returnToApp)(trustedEvent({ sender: webContents }))
    expect(result).toEqual({ __ipc: true, ok: true, data: true })
    expect(webContents.send).toHaveBeenCalledWith('navigate-to', '/')
  })

  it('rejects IPC calls from untrusted frames', async () => {
    const result: any = await getHandler(IPC_CHANNELS.getConfig)({
      senderFrame: { url: 'https://evil.example/renderer/index.html' }
    })
    expect(result).toEqual({ __ipc: true, ok: false, error: 'IPC sender is not trusted' })
  })

  it('removes and restores module channels when module state changes', () => {
    applyModuleStates(['activity'])
    expect(ipcMain.removeHandler).toHaveBeenCalledWith(IPC_CHANNELS.activityTimeline)
    expect(ipcMain.removeHandler).toHaveBeenCalledWith(IPC_CHANNELS.activityRecord)
    const registrations = ipcMain.handle.mock.calls.filter(
      ([channel]) => channel === IPC_CHANNELS.activityTimeline
    ).length
    applyModuleStates([])
    expect(ipcMain.handle.mock.calls.filter(([channel]) => channel === IPC_CHANNELS.activityTimeline).length).toBe(
      registrations + 1
    )
  })
})
