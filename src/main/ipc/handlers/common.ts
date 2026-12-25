import { BrowserWindow } from 'electron'
import { getMainWindow, getSettingsWindow } from '../../windows'

export function getDialogParentWindow(event = null) {
  // 优先挂在发起调用的窗口上，避免从独立设置窗口操作时把主窗口（及其当前页面）带到前台
  const sender = event ? getSenderWindow(event) : null
  if (sender) return sender
  const mainWindow = getMainWindow()
  if (mainWindow && !mainWindow.isDestroyed()) return mainWindow
  const settingsWindow = getSettingsWindow()
  return settingsWindow && !settingsWindow.isDestroyed() ? settingsWindow : undefined
}

export function getSenderWindow(event) {
  const win = BrowserWindow.fromWebContents(event.sender)
  return win && !win.isDestroyed() ? win : null
}
