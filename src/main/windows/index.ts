import { BrowserWindow, dialog, app, nativeTheme, screen, shell } from 'electron'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'node:url'
import { log, getWindowIcon, getResourcesDir } from '../utils'
import { getConfig, saveConfig } from '../services/config'
import { t } from '../services/i18n'
import { IPC_EVENTS } from '../../shared/ipc'
import { createSettingsCloseGuard } from './settingsCloseGuard'
import { createSettingsQuitCoordinator } from './settingsQuitCoordinator'
import { traceStartup } from '../utils/startupTrace'
import {
  RENDERER_READY_TIMEOUT_MS,
  waitForRendererReady,
  type RendererReadinessTarget
} from '../utils/rendererReadiness'

let mainWindow = null
let settingsWindow = null
let settingsWindowCloseGuard: ReturnType<typeof createSettingsCloseGuard> | null = null
let splashWindow = null
let mainWindowShown = false

const settingsQuitCoordinator = createSettingsQuitCoordinator({
  hasSettingsWindow: () => Boolean(settingsWindow && !settingsWindow.isDestroyed()),
  requestClose: () => settingsWindowCloseGuard?.requestClose(),
  resumeQuit: () => app.quit()
})

const STARTUP_BUDGET_MS = 4000
const startupStartedAt = Date.now()

const devServerUrl = process.env.ELECTRON_RENDERER_URL
const isDev = Boolean(devServerUrl)
const isMac = process.platform === 'darwin'
const preloadPath = import.meta.env.ELECTRON_PRELOAD_PATH || path.join(__dirname, '../preload/index.js')

const WINDOW_BACKGROUND = { light: '#f4f5f7', dark: '#141519' }

function getResolvedTheme() {
  const theme = getConfig().appearance.theme || 'system'
  if (theme === 'system') return nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
  return theme
}

function getWindowBackground() {
  return WINDOW_BACKGROUND[getResolvedTheme()] || WINDOW_BACKGROUND.light
}

function getTitleBarOptions() {
  if (isMac) return { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 14 } }
  return { titleBarStyle: 'hidden' }
}

const EXTERNAL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:'])

function isInternalAppUrl(rawUrl) {
  let target
  try {
    target = new URL(rawUrl)
  } catch {
    return false
  }

  if (isDev) {
    try {
      return target.origin === new URL(devServerUrl).origin
    } catch {
      return false
    }
  }

  if (target.protocol !== 'file:') return false
  try {
    const targetPath = fileURLToPath(target)
    return [path.join(__dirname, '../renderer/index.html'), path.join(__dirname, '../renderer/splash.html')].includes(
      targetPath
    )
  } catch {
    return false
  }
}

function openExternalIfAllowed(rawUrl) {
  let target
  try {
    target = new URL(rawUrl)
  } catch {
    return
  }
  if (!EXTERNAL_PROTOCOLS.has(target.protocol)) return
  shell.openExternal(rawUrl).catch((error) => log.warn('打开外部链接失败:', error))
}

// 禁止页面自行打开新窗口或跳转到外部地址；外部 http(s)/mailto 链接交给系统浏览器
function hardenWindowNavigation(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalIfAllowed(url)
    return { action: 'deny' }
  })

  const guardNavigation = (event, url) => {
    if (isInternalAppUrl(url)) return
    event.preventDefault()
    openExternalIfAllowed(url)
  }

  win.webContents.on('will-navigate', guardNavigation)
  win.webContents.on('will-redirect', guardNavigation)
}

// 自绘窗口控制按钮，DevTools 固定底部停靠以保持既有布局
const DEVTOOLS_MODE = 'bottom'
// --hidden：CLI 伴生等后台启动场景，窗口就绪但不显示，由 ntb open 再唤起
const startHidden = process.argv.includes('--hidden')

export function toggleDevTools(win) {
  if (!win || win.isDestroyed()) return
  const contents = win.webContents
  if (contents.isDevToolsOpened()) {
    contents.closeDevTools()
    return
  }
  contents.openDevTools({ mode: DEVTOOLS_MODE })
}

export function refreshWindowTheme() {
  for (const win of [mainWindow, settingsWindow]) {
    if (!win || win.isDestroyed()) continue
    win.setBackgroundColor(getWindowBackground())
  }
}

function createSplashWindow() {
  traceStartup('window:splash:create:start')
  splashWindow = new BrowserWindow({
    width: 400,
    height: 300,
    frame: false,
    transparent: true,
    resizable: false,
    backgroundColor: '#00000000',
    icon: getWindowIcon(),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true
    },
    title: '启动中...'
  })

  hardenWindowNavigation(splashWindow)

  if (isDev) {
    splashWindow.loadURL(devServerUrl + '/splash.html?theme=' + getResolvedTheme())
  } else {
    const splashPath = path.join(__dirname, '../renderer/splash.html')
    splashWindow.loadFile(splashPath, { query: { theme: getResolvedTheme() } })

    const iconDest = path.join(__dirname, '../renderer/assets/icon.png')
    if (!fs.existsSync(iconDest)) {
      const iconSrc = path.join(getResourcesDir(), 'icon.png')
      if (fs.existsSync(iconSrc)) {
        fs.mkdirSync(path.dirname(iconDest), { recursive: true })
        fs.copyFileSync(iconSrc, iconDest)
      }
    }
  }

  splashWindow.center()

  splashWindow.once('ready-to-show', () => {
    // 主窗口已完成 renderer 就绪并显示时，不再让迟到的 splash 盖到主窗口上
    if (splashWindow && !splashWindow.isDestroyed() && !mainWindowShown) {
      splashWindow.show()
      traceStartup('window:splash:shown')
      log.info('启动窗口已显示')
    }
  })

  splashWindow.on('closed', () => {
    traceStartup('window:splash:closed')
    splashWindow = null
  })

  traceStartup('window:splash:create:end')
  return splashWindow
}

function closeSplashWindow() {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.close()
    splashWindow = null
  }
}

function waitForAnimationFrames(target: RendererReadinessTarget, frames: number, timeoutMs: number): Promise<boolean> {
  if (target.isDestroyed()) return Promise.resolve(false)
  const count = Math.max(1, Math.floor(frames))
  return new Promise((resolve) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      resolve(false)
    }, timeoutMs)
    target
      .executeJavaScript(
        `new Promise((resolve) => {
          let remaining = ${count}
          const tick = () => {
            remaining -= 1
            if (remaining <= 0) {
              resolve(true)
              return
            }
            requestAnimationFrame(tick)
          }
          requestAnimationFrame(tick)
        })`,
        true
      )
      .then(
        () => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          resolve(true)
        },
        () => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          resolve(false)
        }
      )
  })
}

function createMainWindow() {
  traceStartup('window:main:create:start')
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 940,
    minHeight: 600,
    show: false,
    backgroundColor: getWindowBackground(),
    icon: getWindowIcon(),
    ...(getTitleBarOptions() as any),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: preloadPath
    },
    title: 'NToolBox'
  })

  hardenWindowNavigation(mainWindow)

  if (isDev) {
    mainWindow.loadURL(devServerUrl)
    mainWindow.webContents.openDevTools({ mode: DEVTOOLS_MODE })
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
  traceStartup('window:main:load-requested')

  let revealScheduled = false
  const scheduleReveal = (reason) => {
    if (revealScheduled) return
    revealScheduled = true
    traceStartup('window:reveal:scheduled', { reason, hidden: startHidden })

    void (async () => {
      if (!mainWindow || mainWindow.isDestroyed()) return
      const ready = await waitForRendererReady(mainWindow.webContents, { timeoutMs: RENDERER_READY_TIMEOUT_MS })
      if (!mainWindow || mainWindow.isDestroyed()) return

      if (ready.ready) {
        traceStartup('window:renderer-ready', {
          waitedMs: Math.round(ready.waitedMs),
          attempts: ready.attempts
        })
      } else {
        traceStartup('window:renderer-timeout', {
          timedOut: ready.timedOut,
          destroyed: ready.destroyed,
          waitedMs: Math.round(ready.waitedMs),
          attempts: ready.attempts
        })
        if (ready.timedOut) {
          log.warn(`等待 renderer 首屏就绪超时 ${RENDERER_READY_TIMEOUT_MS} ms，仍显示主窗口（${reason}）`)
        }
      }

      traceStartup('window:reveal:timer', { hidden: startHidden })
      if (!mainWindow || mainWindow.isDestroyed()) return

      if (startHidden) {
        closeSplashWindow()
        traceStartup('window:hidden-ready', { reason })
        log.info(`主窗口已在后台就绪（${reason}，启动 ${Date.now() - startupStartedAt} ms）`)
        return
      }

      if (process.platform === 'linux') {
        // 先按目标显示器工作区撑满窗口再显示，避免 reveal 后尺寸跳变产生闪烁
        try {
          mainWindow.setBounds(screen.getDisplayMatching(mainWindow.getBounds()).workArea)
        } catch {
          // 取不到显示器信息时退回常规 show + maximize
        }
      }

      // renderer 已完成挂载与初始路由；先显示主窗口（splash 仍覆盖其上），再等待首帧与最大化
      mainWindow.show()
      mainWindowShown = true
      traceStartup('window:shown', { reason })

      if (process.platform === 'linux') {
        // Wayland 下若在首帧呈现前 maximize，窗口会永久无法 unmaximize（compositor 忽略后续还原），
        // 因此先 show 并等待首帧绘制完成，再最大化
        const framesBeforeMaximize = await waitForAnimationFrames(mainWindow.webContents, 2, 800)
        traceStartup('window:frames:pre-maximize', { ok: framesBeforeMaximize })
      }
      if (!mainWindow || mainWindow.isDestroyed()) return

      mainWindow.maximize()
      if (!mainWindow || mainWindow.isDestroyed()) return

      closeSplashWindow()
      traceStartup('window:reveal:done', { reason })
      const startupElapsed = Date.now() - startupStartedAt
      log.info(`主窗口已显示（${reason}，启动 ${startupElapsed} ms）`)
      if (startupElapsed > STARTUP_BUDGET_MS) {
        log.warn(`启动耗时 ${startupElapsed} ms 超出预算 ${STARTUP_BUDGET_MS} ms（${reason}）`)
      }
    })().catch((error) => {
      log.warn('显示主窗口失败:', error?.message || error)
    })
  }

  // 隐藏窗口的首帧在部分环境下不会触发 ready-to-show，加载完成兜底，避免启动页常驻
  mainWindow.once('ready-to-show', () => scheduleReveal('ready-to-show'))
  mainWindow.webContents.once('did-finish-load', () => scheduleReveal('did-finish-load'))

  const sendFullscreenState = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    mainWindow.webContents.send(IPC_EVENTS.windowFullscreen, mainWindow.isFullScreen())
  }

  mainWindow.on('enter-full-screen', sendFullscreenState)
  mainWindow.on('leave-full-screen', sendFullscreenState)

  const sendMaximizedState = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    mainWindow.webContents.send(IPC_EVENTS.windowMaximized, mainWindow.isMaximized())
  }

  mainWindow.on('maximize', sendMaximizedState)
  mainWindow.on('unmaximize', sendMaximizedState)

  mainWindow.on('close', async (event) => {
    if ((app as any).isQuitting) return

    const config = getConfig()

    if (config.app.close_action === 'quit') {
      ;(app as any).isQuitting = true
      log.info('应用已退出')
      // 不拦截本次关闭，避免 preventDefault 与 app.quit() 相互抵消
      setTimeout(() => app.quit(), 0)
      return
    }

    event.preventDefault()

    if (config.app.close_action === 'hide') {
      mainWindow.hide()
      log.info('主窗口已隐藏到系统托盘')
    } else {
      const result = await dialog.showMessageBox(mainWindow, {
        type: 'question',
        title: t('关闭确认'),
        message: t('是否隐藏到系统托盘？'),
        detail: t('选择"隐藏"后，应用将在后台运行。\n选择"退出"将完全关闭应用。'),
        buttons: [t('隐藏'), t('退出')],
        defaultId: 0,
        cancelId: 1,
        checkboxLabel: t('记住我的选择'),
        checkboxChecked: false
      })

      if (result.checkboxChecked) {
        config.app.close_action = result.response === 0 ? 'hide' : 'quit'
        await saveConfig(config)
      }

      if (result.response === 0) {
        mainWindow.hide()
        log.info('主窗口已隐藏')
      } else {
        ;(app as any).isQuitting = true
        log.info('应用已退出')
        app.quit()
      }
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  return mainWindow
}

export function createSettingsWindow(defaultTab = null) {
  if (settingsWindow) {
    if (defaultTab) settingsWindow.webContents.send(IPC_EVENTS.settingsTab, defaultTab)
    settingsWindow.focus()
    return settingsWindow
  }

  const win = new BrowserWindow({
    width: 900,
    height: 650,
    minWidth: 720,
    minHeight: 520,
    resizable: true,
    maximizable: true,
    minimizable: true,
    autoHideMenuBar: true,
    backgroundColor: getWindowBackground(),
    icon: getWindowIcon(),
    ...(isMac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 14 } } : { titleBarStyle: 'hidden' }),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: preloadPath
    },
    title: '设置 - NToolBox'
  })
  settingsWindow = win

  hardenWindowNavigation(win)
  win.setMenu(null)

  const sendMaximizedState = () => {
    if (!win.isDestroyed()) {
      win.webContents.send(IPC_EVENTS.windowMaximized, win.isMaximized())
    }
  }
  win.on('maximize', sendMaximizedState)
  win.on('unmaximize', sendMaximizedState)

  const closeGuard = createSettingsCloseGuard({
    isMac,
    isQuitting: () => Boolean((app as any).isQuitting),
    sendRequest: () => {
      if (!win.isDestroyed()) win.webContents.send(IPC_EVENTS.settingsCloseRequested)
    },
    closeWindow: () => {
      if (!win.isDestroyed()) win.close()
    }
  })
  settingsWindowCloseGuard = closeGuard
  win.on('close', (event) => {
    closeGuard.handleClose(event)
  })

  const hash = defaultTab ? `/settings?tab=${defaultTab}` : '/settings'
  if (isDev) {
    win.loadURL(devServerUrl + '#' + hash)
  } else {
    win.loadFile(path.join(__dirname, '../renderer/index.html'), { hash })
  }

  win.on('closed', () => {
    closeGuard.reset()
    if (settingsWindowCloseGuard === closeGuard) settingsWindowCloseGuard = null
    if (settingsWindow === win) settingsWindow = null
    log.info('设置窗口已关闭')
    settingsQuitCoordinator.settingsWindowClosed()
  })

  log.info('设置窗口已创建')
  return win
}

export function getMainWindow() {
  return mainWindow
}

export function getSettingsWindow() {
  return settingsWindow
}

export function allowSettingsWindowClose() {
  settingsWindowCloseGuard?.allowNextClose()
}

/**
 * Intercepts app.quit() until an open settings window gets a chance to flush
 * its pending auto-save. Returns true when the quit was deferred.
 */
export function holdQuitForSettingsFlush(event: { preventDefault(): void }): boolean {
  if (!settingsQuitCoordinator.beforeQuit()) return false
  event.preventDefault()
  return true
}

export function initWindows() {
  if (!startHidden) createSplashWindow()
  return {
    mainWindow: createMainWindow(),
    createSettingsWindow,
    getMainWindow,
    getSettingsWindow
  }
}
