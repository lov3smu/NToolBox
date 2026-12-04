import { app, dialog } from 'electron'
import { IPC_CHANNELS } from '../../../shared/ipc.js'
import { checkCertificate, listListeningPorts } from '../../services/systemTools.js'
import { getStorageStats, vacuumStorage } from '../../services/storageStats.js'
import { createAppBackup, inspectAppBackup, restoreAppBackup } from '../../services/appBackup.js'
import { defaultDiagnosticsFileName, exportDiagnostics } from '../../services/diagnostics.js'
import { t } from '../../services/i18n.js'
import { getMainWindow, getSettingsWindow } from '../../windows'

const RESTART_DELAY = 1500

function dialogParent() {
  const settingsWindow = getSettingsWindow()
  if (settingsWindow && !settingsWindow.isDestroyed()) return settingsWindow
  const mainWindow = getMainWindow()
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null
}

export function registerSystemHandlers(handle) {
  handle(IPC_CHANNELS.systemPorts, async () => await listListeningPorts())
  handle(IPC_CHANNELS.systemSslCheck, async (_event, target) => await checkCertificate(target))
  handle(IPC_CHANNELS.storageStats, async () => await getStorageStats())
  handle(IPC_CHANNELS.storageVacuum, async () => await vacuumStorage())

  handle(IPC_CHANNELS.diagnosticsExport, async () => {
    const result = await dialog.showSaveDialog(dialogParent(), {
      title: t('导出诊断信息'),
      defaultPath: defaultDiagnosticsFileName(),
      filters: [{ name: t('诊断信息'), extensions: ['txt'] }]
    })
    if (result.canceled || !result.filePath) return { success: false, canceled: true }
    return await exportDiagnostics(result.filePath)
  })

  handle(IPC_CHANNELS.appBackupCreate, async () => {
    const result = await dialog.showOpenDialog(dialogParent(), {
      title: t('选择备份保存目录'),
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || !result.filePaths[0]) return { success: false, canceled: true }
    return await createAppBackup(result.filePaths[0])
  })

  handle(IPC_CHANNELS.appBackupInspect, async () => {
    const result = await dialog.showOpenDialog(dialogParent(), {
      title: t('选择备份目录'),
      properties: ['openDirectory']
    })
    if (result.canceled || !result.filePaths[0]) return { success: false, canceled: true }
    return await inspectAppBackup(result.filePaths[0])
  })

  handle(IPC_CHANNELS.appBackupRestore, async () => {
    const result = await restoreAppBackup()
    if (result?.success) {
      setTimeout(() => {
        app.relaunch()
        app.exit(0)
      }, RESTART_DELAY)
    }
    return result
  })
}
