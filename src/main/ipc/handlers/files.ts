import { clipboard, dialog } from 'electron'
import path from 'path'
import fs from 'fs'
import { log } from '../../utils'
import { t } from '../../services/i18n'
import { getConfig } from '../../services/config'
import { isPathWithinBase } from '../../utils/sanitize'
import { grantFilePath, isFilePathGranted } from '../../utils/fileAccess'
import { getMainWindow, getSettingsWindow } from '../../windows'
import { IPC_CHANNELS } from '../../../shared/ipc'
import { SEND_MAX_TEXT } from '../../../shared/sendTo'

async function collectFiles(dirPath, recursive) {
  const files: any[] = []
  const entries = await fs.promises.readdir(dirPath, { withFileTypes: true })

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name)
    if (entry.isDirectory() && recursive) {
      const subFiles = await collectFiles(fullPath, recursive)
      files.push(...subFiles)
    } else if (entry.isFile()) {
      files.push(fullPath)
    }
  }

  return files
}

// base_path 为空时直接拒绝，避免路径围栏整体失效后暴露任意目录；文件管理可独立配置根目录。
function checkFileBasePath(targetPath, action, scope = 'any') {
  const config = getConfig()
  const roots =
    scope === 'file-manager'
      ? [config.file_manager?.root_path]
      : scope === 'sql'
        ? [config.sql_generator?.base_path]
        : [config.sql_generator?.base_path, config.file_manager?.root_path]
  const configured = roots.filter((basePath) => typeof basePath === 'string' && basePath)
  if (!configured.length) {
    const error = scope === 'file-manager' ? t('尚未配置文件管理目录') : t('尚未配置 SQL 脚本根目录')
    log.warn(`根目录未配置，拒绝${action}:`, targetPath)
    return { error }
  }
  if (!configured.some((basePath) => isPathWithinBase(targetPath, basePath))) {
    log.warn(`拒绝${action}根目录外的路径:`, targetPath)
    return { error: '无权访问该目录' }
  }
  return null
}

function isSamePath(a, b) {
  if (!a || !b) return false
  return path.resolve(String(a)) === path.resolve(String(b))
}

async function entryExists(targetPath) {
  try {
    await fs.promises.lstat(targetPath)
    return true
  } catch {
    return false
  }
}

function validateEntryName(raw) {
  const name = typeof raw === 'string' ? raw.trim() : ''
  if (!name || name === '.' || name === '..') return ''
  if (/[\\/]/.test(name) || name.includes('\0')) return ''
  return name
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length)
  let next = 0
  const runner = async () => {
    while (true) {
      const index = next
      next += 1
      if (index >= items.length) return
      results[index] = await worker(items[index], index)
    }
  }
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, runner))
  return results
}

const STAT_CONCURRENCY = 16
const DIR_STATS_CONCURRENCY = 8

async function getDirectoryStats(dirPath) {
  let size = 0
  let directoryCount = 0
  let fileCount = 0

  try {
    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true })
    const partials = await mapLimit(entries, DIR_STATS_CONCURRENCY, async (entry) => {
      const fullPath = path.join(dirPath, entry.name)
      try {
        if (entry.isDirectory()) {
          const subStats = await getDirectoryStats(fullPath)
          return { size: subStats.size, directoryCount: subStats.directoryCount + 1, fileCount: subStats.fileCount }
        }
        const fileStat = await fs.promises.stat(fullPath)
        return { size: fileStat.size, directoryCount: 0, fileCount: 1 }
      } catch (e) {
        log.warn('无法读取:', fullPath, e.message)
        return null
      }
    })
    for (const partial of partials) {
      if (!partial) continue
      size += partial.size
      directoryCount += partial.directoryCount
      fileCount += partial.fileCount
    }
  } catch (e) {
    log.warn('无法读取目录:', dirPath, e.message)
  }

  return { size, directoryCount, fileCount }
}

export function registerFileManagerHandlers(handle) {
  handle(IPC_CHANNELS.readDirectory, async (_event, dirPath, options: any = {}) => {
    try {
      if (!dirPath || typeof dirPath !== 'string') {
        return { success: false, error: '路径无效' }
      }

      const scope = options?.scope === 'file-manager' ? 'file-manager' : 'sql'
      const denied = checkFileBasePath(dirPath, '读取', scope)
      if (denied) {
        return { success: false, error: denied.error }
      }

      const entries = await fs.promises.readdir(dirPath, { withFileTypes: true })
      const directories: any[] = []
      const files: any[] = []
      const items = await mapLimit(entries, STAT_CONCURRENCY, async (entry) => {
        const fullPath = path.join(dirPath, entry.name)
        try {
          const stat = await fs.promises.stat(fullPath)
          const isDirectory = entry.isDirectory()
          const item = {
            name: entry.name,
            path: fullPath,
            created: stat.birthtimeMs || stat.mtimeMs,
            modified: stat.mtimeMs,
            isDirectory,
            size: isDirectory ? null : stat.size
          }
          if (isDirectory && options.withDirectorySize) {
            item.size = (await getDirectoryStats(fullPath)).size
          }
          return item
        } catch (e) {
          log.warn('无法读取文件信息:', fullPath, e.message)
          return null
        }
      })

      for (const item of items) {
        if (!item) continue
        if (item.isDirectory) directories.push(item)
        else files.push(item)
      }

      return { success: true, directories, files }
    } catch (e) {
      log.error('读取目录失败:', e)
      return { success: false, error: e.message }
    }
  })

  handle(IPC_CHANNELS.searchDirectory, async (_event, rootPath, keyword, options: any = {}) => {
    try {
      if (!rootPath || typeof rootPath !== 'string') {
        return { success: false, error: '路径无效' }
      }

      const scope = options?.scope === 'file-manager' ? 'file-manager' : 'sql'
      const denied = checkFileBasePath(rootPath, '搜索', scope)
      if (denied) {
        return { success: false, error: denied.error }
      }

      const term = typeof keyword === 'string' ? keyword.trim().toLowerCase() : ''
      if (!term) {
        return { success: true, items: [], truncated: false }
      }

      const limit = 500
      const maxDepth = 12
      const maxVisited = 20000
      const statPrefetch = 8
      const items: any[] = []
      let visited = 0
      let truncated = false

      const statForSearch = async (targetPath) => {
        try {
          return { stat: await fs.promises.stat(targetPath) }
        } catch (error) {
          return { error }
        }
      }

      const walk = async (dirPath, depth) => {
        let entries
        try {
          entries = await fs.promises.readdir(dirPath, { withFileTypes: true })
        } catch (e) {
          log.warn('搜索时无法读取目录:', dirPath, e.message)
          return
        }

        const statTasks = new Map<number, Promise<any>>()
        let nextPrefetchIndex = 0
        const prefetchStats = (fromIndex) => {
          const end = Math.min(entries.length, fromIndex + statPrefetch)
          while (nextPrefetchIndex < end) {
            const index = nextPrefetchIndex
            nextPrefetchIndex += 1
            const candidate = entries[index]
            if (!candidate || !candidate.name.toLowerCase().includes(term)) continue
            statTasks.set(index, statForSearch(path.join(dirPath, candidate.name)))
          }
        }

        for (let index = 0; index < entries.length; index += 1) {
          const entry = entries[index]
          if (items.length >= limit || visited >= maxVisited) {
            truncated = true
            return
          }
          visited++
          prefetchStats(index)

          const fullPath = path.join(dirPath, entry.name)
          const isDirectory = entry.isDirectory()

          if (entry.name.toLowerCase().includes(term)) {
            const statTask = statTasks.get(index)
            statTasks.delete(index)
            const result = await (statTask || statForSearch(fullPath))
            if (!result.stat) {
              log.warn('搜索时无法读取文件信息:', fullPath, result.error?.message)
            } else {
              try {
                const stat = result.stat
                const item = {
                  name: entry.name,
                  path: fullPath,
                  relativePath: path.relative(rootPath, fullPath),
                  created: stat.birthtimeMs || stat.mtimeMs,
                  modified: stat.mtimeMs,
                  isDirectory,
                  size: isDirectory ? null : stat.size
                }
                if (isDirectory && options.withDirectorySize) {
                  item.size = (await getDirectoryStats(fullPath)).size
                }
                items.push(item)
              } catch (e) {
                log.warn('搜索时无法读取文件信息:', fullPath, e.message)
              }
            }
          }

          if (isDirectory && depth < maxDepth) {
            await walk(fullPath, depth + 1)
          }
        }
      }

      await walk(rootPath, 0)

      return { success: true, items, truncated }
    } catch (e) {
      log.error('搜索目录失败:', e)
      return { success: false, error: e.message }
    }
  })

  handle(IPC_CHANNELS.getItemInfo, async (_event, itemPath) => {
    try {
      if (!itemPath || typeof itemPath !== 'string') {
        return { success: false, error: '路径无效' }
      }

      const denied = checkFileBasePath(itemPath, '访问')
      if (denied) {
        return { success: false, error: denied.error }
      }

      const stat = await fs.promises.stat(itemPath)
      const isDirectory = stat.isDirectory()

      const info: any = {
        name: path.basename(itemPath),
        type: isDirectory ? '文件夹' : '文件',
        location: itemPath,
        created: stat.birthtimeMs || stat.ctimeMs,
        modified: stat.mtimeMs,
        accessed: stat.atimeMs
      }

      if (isDirectory) {
        const stats = await getDirectoryStats(itemPath)
        info.size = stats.size
        info.sizeOnDisk = stats.size
        info.directoryCount = stats.directoryCount
        info.fileCount = stats.fileCount
      } else {
        info.size = stat.size
        info.sizeOnDisk = stat.size
      }

      return { success: true, info }
    } catch (e) {
      log.error('获取信息失败:', e)
      return { success: false, error: e.message }
    }
  })

  handle(IPC_CHANNELS.readTextDocument, async (_event, filePath) => {
    try {
      if (!filePath || typeof filePath !== 'string') {
        return { success: false, error: '路径无效' }
      }

      const denied = checkFileBasePath(filePath, '读取')
      if (denied) {
        return { success: false, error: denied.error }
      }

      const stat = await fs.promises.stat(filePath)
      if (!stat.isFile()) {
        return { success: false, error: '不是文件' }
      }
      if (stat.size > SEND_MAX_TEXT) {
        return { success: false, error: '文件过大，无法发送' }
      }

      const content = await fs.promises.readFile(filePath, 'utf-8')
      return { success: true, content }
    } catch (e) {
      log.error('读取文件失败:', e)
      return { success: false, error: e.message }
    }
  })

  handle(IPC_CHANNELS.createDirectory, async (_event, parentPath, rawName) => {
    try {
      if (!parentPath || typeof parentPath !== 'string') return { success: false, error: t('路径无效') }
      const denied = checkFileBasePath(parentPath, '创建目录', 'file-manager')
      if (denied) return { success: false, error: denied.error }
      const name = validateEntryName(rawName)
      if (!name) return { success: false, error: t('名称无效') }
      const targetPath = path.join(parentPath, name)
      const targetDenied = checkFileBasePath(targetPath, '创建目录', 'file-manager')
      if (targetDenied) return { success: false, error: targetDenied.error }
      if (await entryExists(targetPath)) return { success: false, error: t('同名文件或文件夹已存在') }
      await fs.promises.mkdir(targetPath)
      return { success: true, path: targetPath }
    } catch (error) {
      log.error('创建目录失败:', error)
      return { success: false, error: error.message }
    }
  })

  handle(IPC_CHANNELS.renameEntry, async (_event, sourcePath, rawName) => {
    try {
      if (!sourcePath || typeof sourcePath !== 'string') return { success: false, error: t('路径无效') }
      const basePath = getConfig().file_manager?.root_path
      if (basePath && isSamePath(sourcePath, basePath)) {
        return { success: false, error: t('不能重命名脚本根目录') }
      }
      const denied = checkFileBasePath(sourcePath, '重命名', 'file-manager')
      if (denied) return { success: false, error: denied.error }
      const name = validateEntryName(rawName)
      if (!name) return { success: false, error: t('名称无效') }
      const targetPath = path.join(path.dirname(sourcePath), name)
      if (isSamePath(sourcePath, targetPath)) return { success: true, path: targetPath }
      const targetDenied = checkFileBasePath(targetPath, '重命名', 'file-manager')
      if (targetDenied) return { success: false, error: targetDenied.error }
      if (!(await entryExists(sourcePath))) return { success: false, error: t('源文件或文件夹不存在') }
      if (await entryExists(targetPath)) return { success: false, error: t('同名文件或文件夹已存在') }
      await fs.promises.rename(sourcePath, targetPath)
      return { success: true, path: targetPath }
    } catch (error) {
      log.error('重命名失败:', error)
      return { success: false, error: error.message }
    }
  })

  handle(IPC_CHANNELS.deleteEntry, async (_event, targetPath) => {
    try {
      if (!targetPath || typeof targetPath !== 'string') return { success: false, error: t('路径无效') }
      const basePath = getConfig().file_manager?.root_path
      if (basePath && isSamePath(targetPath, basePath)) {
        return { success: false, error: t('不能删除脚本根目录') }
      }
      const denied = checkFileBasePath(targetPath, '删除', 'file-manager')
      if (denied) return { success: false, error: denied.error }
      if (!(await entryExists(targetPath))) return { success: false, error: t('源文件或文件夹不存在') }
      await fs.promises.rm(targetPath, { recursive: true, force: false })
      return { success: true }
    } catch (error) {
      log.error('删除失败:', error)
      return { success: false, error: error.message }
    }
  })

  handle(IPC_CHANNELS.moveEntry, async (_event, sourcePath, targetDirectory) => {
    try {
      if (!sourcePath || !targetDirectory) return { success: false, error: t('路径无效') }
      const basePath = getConfig().file_manager?.root_path
      if (basePath && isSamePath(sourcePath, basePath)) {
        return { success: false, error: t('不能移动脚本根目录') }
      }
      const sourceDenied = checkFileBasePath(sourcePath, '移动', 'file-manager')
      if (sourceDenied) return { success: false, error: sourceDenied.error }
      const targetDenied = checkFileBasePath(targetDirectory, '移动', 'file-manager')
      if (targetDenied) return { success: false, error: targetDenied.error }
      if (!(await entryExists(sourcePath))) return { success: false, error: t('源文件或文件夹不存在') }
      if (!(await entryExists(targetDirectory))) return { success: false, error: t('目标文件夹不存在') }
      const stat = await fs.promises.stat(targetDirectory)
      if (!stat.isDirectory()) return { success: false, error: t('目标必须是文件夹') }
      if (isPathWithinBase(targetDirectory, sourcePath)) {
        return { success: false, error: t('不能移动到自身或其子目录') }
      }
      const targetPath = path.join(targetDirectory, path.basename(sourcePath))
      if (isSamePath(sourcePath, targetPath)) return { success: true, path: targetPath }
      const finalDenied = checkFileBasePath(targetPath, '移动', 'file-manager')
      if (finalDenied) return { success: false, error: finalDenied.error }
      if (await entryExists(targetPath)) return { success: false, error: t('同名文件或文件夹已存在') }
      await fs.promises.rename(sourcePath, targetPath)
      return { success: true, path: targetPath }
    } catch (error) {
      log.error('移动失败:', error)
      return { success: false, error: error.message }
    }
  })
}

export function registerFileHandlers(handle) {
  handle(IPC_CHANNELS.copyToClipboard, async (_event, itemPath, recursive = false) => {
    try {
      if (!itemPath || typeof itemPath !== 'string') {
        return false
      }

      if (checkFileBasePath(itemPath, '访问')) {
        return false
      }

      let filePaths: any[] = []

      const stat = await fs.promises.stat(itemPath)

      if (stat.isDirectory()) {
        filePaths = await collectFiles(itemPath, recursive)
      } else {
        filePaths = [itemPath]
      }

      const text = filePaths.join('\n')
      clipboard.writeText(text)
      return true
    } catch (e) {
      log.error('复制失败:', e)
      return false
    }
  })

  handle(IPC_CHANNELS.copyRichText, async (_event, html, text) => {
    try {
      if (typeof html !== 'string' || !html.trim()) return false
      if (html.length > 8 * 1024 * 1024) return false
      const plain = typeof text === 'string' ? text : ''
      clipboard.write({ html, text: plain })
      return true
    } catch (e) {
      log.error('复制富文本失败:', e)
      return false
    }
  })

  handle(IPC_CHANNELS.selectSqlFile, async () => {
    const mainWindow = getMainWindow()
    const settingsWindow = getSettingsWindow()
    const parentWindow = settingsWindow && !settingsWindow.isDestroyed() ? settingsWindow : mainWindow
    const result: any = await dialog.showOpenDialog(parentWindow, {
      title: t('选择SQL文件'),
      filters: [{ name: t('SQL文件'), extensions: ['sql'] }],
      properties: ['openFile']
    })
    if (!result.canceled) {
      for (const filePath of result.filePaths || []) grantFilePath(filePath)
    }
    return result
  })

  handle(IPC_CHANNELS.readFile, async (_event, filePath) => {
    if (!isFilePathGranted(filePath)) {
      log.warn('拒绝读取未授权文件:', filePath)
      return { success: false, error: '文件路径未授权，请通过文件选择对话框重新选择' }
    }
    try {
      const content = await fs.promises.readFile(filePath, 'utf-8')
      return { success: true, content }
    } catch (e) {
      log.error('读取文件失败:', e)
      return { success: false, error: e.message }
    }
  })

  handle(IPC_CHANNELS.saveSqlFile, async (_event, defaultPath) => {
    const mainWindow = getMainWindow()
    const settingsWindow = getSettingsWindow()
    const parentWindow = settingsWindow && !settingsWindow.isDestroyed() ? settingsWindow : mainWindow
    const result: any = await dialog.showSaveDialog(parentWindow, {
      title: t('保存SQL转储文件'),
      defaultPath: defaultPath || 'dump.sql',
      filters: [{ name: t('SQL文件'), extensions: ['sql'] }]
    })
    if (!result.canceled && result.filePath) grantFilePath(result.filePath)
    return result
  })

  handle(IPC_CHANNELS.writeFile, async (_event, filePath, content) => {
    if (!isFilePathGranted(filePath)) {
      log.warn('拒绝写入未授权文件:', filePath)
      return { success: false, error: '文件路径未授权，请通过保存对话框重新选择' }
    }
    try {
      await fs.promises.writeFile(filePath, content, 'utf-8')
      return { success: true }
    } catch (e) {
      log.error('写入文件失败:', e)
      return { success: false, error: e.message }
    }
  })
}
