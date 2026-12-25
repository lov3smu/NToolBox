import { traceStartup } from './utils/startupTrace'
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
import { closeAllRedisSessions } from './services/redis/index'
import { killAllTerminals } from './services/terminal/index'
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
import { holdQuitForSettingsFlush, initWindows, getMainWindow, refreshWindowTheme } from './windows'
import { createTray, destroyTray, createAppMenu } from './ui'

traceStartup('main:entry')
app.commandLine.appendSwitch('disable-gpu-cache')

if (process.platform === 'linux') {
  app.commandLine.appendSwitch('disable-accelerated-video-decode')
}

// 单实例锁：重复启动时聚焦已有主窗口，并避免第二个实例并发执行存储迁移
const singleInstanceLock = app.requestSingleInstanceLock()
if (!singleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const win = getMainWindow()
    if (!win) return
    if (win.isMinimized()) win.restore()
    if (!win.isVisible()) win.show()
    win.focus()
  })
}

// 配置/数据/缓存/日志按平台规范分目录；目录名固定，不随 app name 变化
traceStartup('storage:start')
const storage = singleInstanceLock ? prepareStorageLayout(app) : null
if (storage) traceStartup('storage:end', { actions: storage.actions.length, warnings: storage.warnings.length })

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

let quitCleanupStarted = false

app.on('before-quit', (event) => {
  if (holdQuitForSettingsFlush(event)) return
  ;(app as any).isQuitting = true
  if (quitCleanupStarted) return
  quitCleanupStarted = true
  // 正常退出清除 SQLite 运行标记，避免下次启动误判为崩溃后自检
  clearDatabaseOpenMarker(getDatabasePath())
  stopBackupScheduler()
  stopScheduledTasks()
  stopCliServer()
  stopMcpServer()
  void closeAllRedisSessions()
  killAllTerminals()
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
  if (!singleInstanceLock || !storage) return
  traceStartup('when-ready:start')
  traceStartup('logger:start')
  let loggerOk = true
  try {
    await initLogger()
  } catch (e) {
    loggerOk = false
    process.stderr.write(`初始化日志失败: ${e?.stack || e}\n`)
  }
  traceStartup('logger:end', { ok: loggerOk })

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

  traceStartup('managed-profile:start')
  await initManagedProfile()
  traceStartup('managed-profile:end')

  traceStartup('config:start')
  const loadedConfig = await loadConfig()
  traceStartup('config:end', { ok: Boolean(loadedConfig) })
  if (!loadedConfig) {
    log.error('配置加载失败')
    return
  }

  setLocale(loadedConfig.appearance?.language)
  nativeTheme.themeSource = loadedConfig.appearance?.theme || 'system'
  nativeTheme.on('updated', refreshWindowTheme)

  traceStartup('network:start')
  let networkOk = true
  try {
    await applyNetworkConfig(loadedConfig)
  } catch (error) {
    networkOk = false
    log.warn('应用网络配置失败:', error.message)
  }
  traceStartup('network:end', { ok: networkOk })

  // 开发模式下 macOS 的 Dock 图标是 Electron 默认图标，需要手动替换；打包后由 .icns 提供
  if (process.platform === 'darwin' && process.env.ELECTRON_RENDERER_URL && app.dock) {
    const devIcon = getIconPath()
    if (devIcon) app.dock.setIcon(devIcon)
  }

  traceStartup('ipc:register:start')
  setupIPCHandlers()
  traceStartup('ipc:register:end')

  // 窗口加载只需要配置与 IPC；先让 renderer 开始加载，再并行执行不阻塞首屏的保留策略、剪贴板和后台任务
  traceStartup('window:init:start')
  const { mainWindow, createSettingsWindow } = initWindows()
  traceStartup('window:init:end')
  createAppMenu(mainWindow, checkForUpdates, createSettingsWindow)
  createTray(mainWindow, checkForUpdates, createSettingsWindow)
  startAutoUpdateCheck(mainWindow)

  // 保留策略先于剪贴板历史加载，避免清理后的旧记录被内存状态重新写回
  traceStartup('retention:start')
  await applyRetentionPolicy().catch((error) => log.warn('应用数据保留策略失败:', error.message))
  traceStartup('retention:end')
  traceStartup('clipboard:init:start')
  await initClipboardHistory()
  traceStartup('clipboard:init:end')
  startBackupScheduler()
  startScheduledTasks()
  startAutomationEngine()
  traceStartup('schedulers:started')
  // 自动备份不阻塞启动；同一目录 24 小时内只生成一份
  traceStartup('backup:start')
  runAutoBackup(loadedConfig)
    .then(() => traceStartup('backup:done'))
    .catch((error) => {
      traceStartup('backup:failed')
      log.warn('自动备份失败:', error.message)
    })
  traceStartup('fts:start')
  ensureChatSearchIndex()
    .then(() => traceStartup('fts:done'))
    .catch((error) => {
      traceStartup('fts:failed')
      log.warn('构建会话全文索引失败:', error.message)
    })

  traceStartup('mcp:init:start')
  initMcp()
    .then(() => traceStartup('mcp:init:done'))
    .catch((error) => {
      traceStartup('mcp:init:failed')
      log.warn('初始化 MCP 服务失败:', error.message)
    })

  if (loadedConfig.app?.cli_server_enabled !== false) {
    traceStartup('cli:start')
    startCliServer({ version: app.getVersion() })
      .then(() => traceStartup('cli:ready'))
      .catch((error) => {
        traceStartup('cli:failed')
        log.warn('启动 CLI 伴生服务失败:', error.message)
      })
  } else {
    traceStartup('cli:disabled')
  }

  traceStartup('mcp-server:start')
  applyMcpServerConfig(undefined, { version: app.getVersion() })
    .then(() => traceStartup('mcp-server:ready'))
    .catch((error) => {
      traceStartup('mcp-server:failed')
      log.warn('启动 MCP Server 失败:', error.message)
    })

  if (!shouldHide) setTimeout(() => promptAutoStartOnFirstLaunch(getMainWindow()), 1000)

  traceStartup('app:when-ready:done')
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
