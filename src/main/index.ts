import { app, nativeTheme, powerMonitor } from 'electron'
import { log, initLogger, getIconPath } from './utils'
import { prepareStorageLayout } from './utils/storageLayout'
import { APP_ID } from '../shared/constants/app'
import { loadConfig } from './services/config'
import { initManagedProfile } from './services/managedProfile'
import { startAutoUpdateCheck, checkForUpdates } from './services/updater'
import { promptAutoStartOnFirstLaunch } from './services/autostart'
import { initClipboardHistory, stopClipboardHistory } from './services/clipboard'
import { closeAllSshTunnels } from './services/database/sshTunnel'
import { shutdownJdbcBridges } from './services/database/engines/jdbcBridge'
import { startBackupScheduler, stopBackupScheduler } from './services/database/backupScheduler'
import { startScheduledTasks, stopScheduledTasks } from './services/automation/scheduledTasks'
import { startAutomationEngine } from './services/automation/index'
import { ensureChatSearchIndex } from './services/sqlite/chatRepository'
import { getDatabasePath } from './services/sqlite/index'
import { clearDatabaseOpenMarker } from './services/sqlite/startupCheck'
import { applyRetentionPolicy } from './services/retention'
import { runAutoBackup } from './services/appBackup'
import { initMcp, stopMcp } from './services/extensions/mcp'
import { startCliServer, stopCliServer } from './services/servers'
import { applyMcpServerConfig, stopMcpServer } from './services/servers'
import { applyNetworkConfig } from './services/network'
import { setLocale } from './services/i18n'
import { lockPasswordVault } from './services/passwordVault'
import { setupIPCHandlers } from './ipc'
import { initWindows, getMainWindow, refreshWindowTheme } from './windows'
import { createTray, destroyTray, createAppMenu } from './ui'

// 配置/数据/缓存/日志按平台规范分目录；目录名固定，不随 app name 变化
const storage = prepareStorageLayout(app)
app.commandLine.appendSwitch('disable-gpu-cache')

if (process.platform === 'linux') {
  app.commandLine.appendSwitch('disable-accelerated-video-decode')
}

process.on('uncaughtException', (error) => {
  if ((error as NodeJS.ErrnoException).code === 'EPIPE') {
    return
  }
  log.error('Uncaught exception:', error)
})

process.stdout.on('error', (error) => {
  if ((error as NodeJS.ErrnoException).code === 'EPIPE') {
    return
  }
  log.error('stdout error:', error)
})

process.stderr.on('error', (error) => {
  if ((error as NodeJS.ErrnoException).code === 'EPIPE') {
    return
  }
  log.error('stderr error:', error)
})

// Windows 任务栏分组/通知需要与安装包一致的 AppUserModelID（开发模式同样生效）
if (process.platform === 'win32') {
  app.setAppUserModelId(APP_ID)
}

app.on('before-quit', () => {
  ;(app as any).isQuitting = true
  // 正常退出清除 SQLite 运行标记，避免下次启动误判为崩溃后自检
  clearDatabaseOpenMarker(getDatabasePath())
  stopBackupScheduler()
  stopScheduledTasks()
  stopCliServer()
  stopMcpServer()
  closeAllSshTunnels()
  shutdownJdbcBridges()
  stopMcp()
  stopClipboardHistory()
  destroyTray()
})

// 页面重载、渲染进程崩溃或窗口销毁时立即锁定密码保险库，避免内存密钥残留
app.on('web-contents-created', (_event, contents) => {
  contents.on('did-start-loading', () => lockPasswordVault())
  contents.on('render-process-gone', () => lockPasswordVault())
  contents.on('destroyed', () => lockPasswordVault())
})

try {
  powerMonitor.on('lock-screen', () => lockPasswordVault())
  powerMonitor.on('suspend', () => lockPasswordVault())
} catch (error) {
  log.warn('注册密码保险库自动锁定失败:', error.message)
}

app.whenReady().then(async () => {
  try {
    await initLogger()
  } catch (e) {
    process.stderr.write(`初始化日志失败: ${e?.stack || e}\n`)
  }

  log.info('========================================')
  log.info('应用启动')
  log.info('========================================')
  log.info('配置目录:', storage.paths.configDir)
  log.info('数据目录:', storage.paths.dataDir)
  log.info('缓存目录:', storage.paths.cacheDir)
  log.info('日志目录:', storage.paths.logsDir)
  if (storage.actions.length) log.info(`存储布局迁移完成，共 ${storage.actions.length} 项`)
  for (const warning of storage.warnings) log.warn(warning)

  const shouldHide = process.argv.includes('--hidden')
  log.info('启动模式:', shouldHide ? '隐藏' : '正常')

  await initManagedProfile()

  const loadedConfig = await loadConfig()
  if (!loadedConfig) {
    log.error('配置加载失败')
    return
  }

  setLocale(loadedConfig.appearance?.language)
  nativeTheme.themeSource = loadedConfig.appearance?.theme || 'system'
  nativeTheme.on('updated', refreshWindowTheme)

  try {
    await applyNetworkConfig(loadedConfig)
  } catch (error) {
    log.warn('应用网络配置失败:', error.message)
  }

  // 开发模式下 macOS 的 Dock 图标是 Electron 默认图标，需要手动替换；打包后由 .icns 提供
  if (process.platform === 'darwin' && process.env.ELECTRON_RENDERER_URL && app.dock) {
    const devIcon = getIconPath()
    if (devIcon) app.dock.setIcon(devIcon)
  }

  setupIPCHandlers()
  // 保留策略先于剪贴板历史加载，避免清理后的旧记录被内存状态重新写回
  await applyRetentionPolicy().catch((error) => log.warn('应用数据保留策略失败:', error.message))
  await initClipboardHistory()
  startBackupScheduler()
  startScheduledTasks()
  startAutomationEngine()
  // 自动备份不阻塞启动；同一目录 24 小时内只生成一份
  runAutoBackup(loadedConfig).catch((error) => log.warn('自动备份失败:', error.message))
  ensureChatSearchIndex().catch((error) => log.warn('构建会话全文索引失败:', error.message))

  initMcp().catch((error) => log.warn('初始化 MCP 服务失败:', error.message))

  startCliServer({ version: app.getVersion() }).catch((error) => log.warn('启动 CLI 伴生服务失败:', error.message))

  applyMcpServerConfig(undefined, { version: app.getVersion() }).catch((error) =>
    log.warn('启动 MCP Server 失败:', error.message)
  )

  const { mainWindow, createSettingsWindow } = initWindows()
  createAppMenu(mainWindow, checkForUpdates, createSettingsWindow)
  createTray(mainWindow, checkForUpdates, createSettingsWindow)
  startAutoUpdateCheck(mainWindow)

  if (!shouldHide) setTimeout(() => promptAutoStartOnFirstLaunch(getMainWindow()), 1000)

  log.info('应用启动完成')
})

app.on('window-all-closed', () => {
  if (!(app as any).isQuitting) app.quit()
})

app.on('activate', () => {
  const win = getMainWindow()
  if (win && !win.isDestroyed()) {
    win.show()
    if (win.isMinimized()) win.restore()
  }
})
