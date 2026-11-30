import { dialog } from 'electron'
import path from 'path'
import fs from 'fs'
import { log } from '../../utils'
import { t } from '../../services/i18n.js'
import { getAppPaths } from '../../utils/appPaths.js'
import { IPC_CHANNELS } from '../../../shared/ipc'
import { getDialogParentWindow } from './common'

const BACKGROUND_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'bmp']
const BACKGROUND_MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  bmp: 'image/bmp'
}
const MAX_BACKGROUND_SIZE = 20 * 1024 * 1024
const BACKGROUND_FILE = /^background\.[a-z0-9]+$/i

function getBackgroundDir() {
  return path.join(getAppPaths().dataDir, 'appearance')
}

async function listBackgroundFiles() {
  const dir = getBackgroundDir()
  try {
    const entries = await fs.promises.readdir(dir)
    return entries.filter((name) => BACKGROUND_FILE.test(name)).map((name) => path.join(dir, name))
  } catch {
    return []
  }
}

async function readStoredBackground() {
  const [file] = await listBackgroundFiles()
  if (!file) return { success: false }

  const ext = path.extname(file).slice(1).toLowerCase()
  const mime = BACKGROUND_MIME[ext]
  if (!mime) return { success: false }

  const data = await fs.promises.readFile(file)
  return { success: true, fileName: path.basename(file), mime, data }
}

export function registerAppearanceHandlers(handle) {
  handle(IPC_CHANNELS.appearanceBackgroundGet, async () => {
    try {
      return await readStoredBackground()
    } catch (e) {
      log.error('读取背景图片失败:', e)
      return { success: false }
    }
  })

  handle(IPC_CHANNELS.appearanceBackgroundSelect, async () => {
    const result = await dialog.showOpenDialog(getDialogParentWindow(), {
      title: t('选择背景图片'),
      properties: ['openFile'],
      filters: [{ name: t('图片文件'), extensions: BACKGROUND_EXTENSIONS }]
    })
    if (result.canceled || !result.filePaths[0]) return { canceled: true }

    const sourcePath = result.filePaths[0]
    const ext = path.extname(sourcePath).slice(1).toLowerCase()
    const mime = BACKGROUND_MIME[ext]
    if (!mime) return { success: false, error: t('不支持的图片格式') }

    try {
      const stat = await fs.promises.stat(sourcePath)
      if (!stat.isFile()) return { success: false, error: t('不是有效的图片文件') }
      if (stat.size > MAX_BACKGROUND_SIZE) return { success: false, error: t('背景图片不能超过 20MB') }

      const dir = getBackgroundDir()
      await fs.promises.mkdir(dir, { recursive: true })
      for (const file of await listBackgroundFiles()) {
        await fs.promises.unlink(file).catch(() => {})
      }

      const target = path.join(dir, `background.${ext === 'jpeg' ? 'jpg' : ext}`)
      await fs.promises.copyFile(sourcePath, target)
      const data = await fs.promises.readFile(target)
      return {
        success: true,
        fileName: path.basename(target),
        mime: BACKGROUND_MIME[path.extname(target).slice(1)],
        data
      }
    } catch (e) {
      log.error('选择背景图片失败:', e)
      return { success: false, error: e.message }
    }
  })

  handle(IPC_CHANNELS.appearanceBackgroundClear, async () => {
    try {
      for (const file of await listBackgroundFiles()) {
        await fs.promises.unlink(file)
      }
      return { success: true }
    } catch (e) {
      log.error('清除背景图片失败:', e)
      return { success: false, error: e.message }
    }
  })
}
