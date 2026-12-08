// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import fs from 'fs'
import path from 'path'
import { dialog } from 'electron'
import { log } from '../utils'
import { t } from './i18n'
import { getDataDir } from '../utils/path'
import { writeFileAtomic } from '../utils/atomicFile'
import { grantFilePath, isFilePathGranted } from '../utils/fileAccess'
import { isPathWithinBase } from '../utils/sanitize'
import {
  MARKDOWN_DOCUMENT_LIMITS,
  normalizeRecentDocuments,
  normalizeRecentFolders
} from '../../shared/markdownDocument'

const FILE_NAME = 'markdown-recents.json'
const MAX_BYTES = MARKDOWN_DOCUMENT_LIMITS.maxBytes
const DOCUMENT_EXTENSIONS = new Set(['.md', '.markdown', '.mdown', '.txt'])
const SKIPPED_DIRECTORY_NAMES = new Set(['node_modules'])

let store = null
let loading = null
// 本次会话打开过的目录：清空最近记录后仍可读写，重启即失效
const sessionFolders = new Set<any>()
const MAX_SESSION_FOLDERS = 32

function rememberSessionFolder(folderPath) {
  const resolved = path.resolve(folderPath)
  sessionFolders.delete(resolved)
  sessionFolders.add(resolved)
  while (sessionFolders.size > MAX_SESSION_FOLDERS) {
    sessionFolders.delete(sessionFolders.values().next().value)
  }
}

function isWithinSessionFolder(targetPath) {
  for (const folderPath of sessionFolders) {
    if (isPathWithinBase(targetPath, folderPath)) return true
  }
  return false
}

function recentsPath() {
  return path.join(getDataDir(), FILE_NAME)
}

async function loadStore() {
  if (store) return store
  if (!loading) {
    loading = (async () => {
      try {
        const raw = await fs.promises.readFile(recentsPath(), 'utf8')
        const parsed = JSON.parse(raw)
        store = {
          documents: normalizeRecentDocuments(parsed?.recentDocuments),
          folders: normalizeRecentFolders(parsed?.recentFolders)
        }
      } catch {
        store = { documents: [], folders: [] }
      }
      return store
    })()
  }
  return loading
}

async function persistRecents() {
  try {
    await fs.promises.mkdir(getDataDir(), { recursive: true })
    await writeFileAtomic(
      recentsPath(),
      JSON.stringify({ recentDocuments: store.documents, recentFolders: store.folders }, null, 2),
      'utf8'
    )
  } catch (error) {
    log.warn('保存 Markdown 最近文件失败:', error.message)
  }
}

async function rememberRecent(filePath) {
  const current = await loadStore()
  const resolved = path.resolve(filePath)
  current.documents = normalizeRecentDocuments([
    { path: resolved, name: path.basename(resolved), openedAt: Date.now() },
    ...current.documents.filter((item) => item.path !== resolved)
  ])
  await persistRecents()
  return current.documents
}

async function forgetRecent(filePath) {
  const current = await loadStore()
  const next = current.documents.filter((item) => item.path !== filePath)
  if (next.length !== current.documents.length) {
    current.documents = next
    await persistRecents()
  }
  return current.documents
}

async function rememberRecentFolder(folderPath) {
  const current = await loadStore()
  const resolved = path.resolve(folderPath)
  current.folders = normalizeRecentFolders([
    { path: resolved, name: path.basename(resolved) || resolved, openedAt: Date.now() },
    ...current.folders.filter((item) => item.path !== resolved)
  ])
  await persistRecents()
  return current.folders
}

async function canAccessDocument(filePath) {
  if (isFilePathGranted(filePath)) return true
  if (isWithinSessionFolder(filePath)) return true
  const current = await loadStore()
  if (current.documents.some((item) => item.path === filePath)) return true
  return current.folders.some((folder) => isPathWithinBase(filePath, folder.path))
}

async function canAccessFolder(folderPath) {
  if (isFilePathGranted(folderPath)) return true
  if (isWithinSessionFolder(folderPath)) return true
  const current = await loadStore()
  return current.folders.some((folder) => isPathWithinBase(folderPath, folder.path))
}

function sortTreeNodes(nodes) {
  nodes.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'directory' ? -1 : 1
    return a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' })
  })
}

// 只读列出受支持的文档，符号链接与隐藏目录跳过，避免越出已打开目录
async function buildDirectoryTree(rootPath) {
  const state = { entries: 0, truncated: false }
  const visit = async (dirPath, depth) => {
    let dirEntries
    try {
      dirEntries = await fs.promises.readdir(dirPath, { withFileTypes: true })
    } catch {
      return []
    }
    const nodes: any[] = []
    for (const entry of dirEntries) {
      if (state.entries >= MARKDOWN_DOCUMENT_LIMITS.treeMaxEntries) {
        state.truncated = true
        break
      }
      const name = entry.name
      if (name.startsWith('.') || SKIPPED_DIRECTORY_NAMES.has(name)) continue
      const fullPath = path.join(dirPath, name)
      if (entry.isDirectory()) {
        if (depth >= MARKDOWN_DOCUMENT_LIMITS.treeMaxDepth) {
          state.truncated = true
          continue
        }
        state.entries += 1
        nodes.push({ name, path: fullPath, type: 'directory', children: await visit(fullPath, depth + 1) })
      } else if (entry.isFile() && DOCUMENT_EXTENSIONS.has(path.extname(name).toLowerCase())) {
        state.entries += 1
        nodes.push({ name, path: fullPath, type: 'file' })
      }
    }
    sortTreeNodes(nodes)
    return nodes
  }
  return { tree: await visit(rootPath, 0), truncated: state.truncated }
}

function normalizePathInput(value) {
  return typeof value === 'string' ? value.trim() : ''
}

async function readDirectoryTree(rawPath) {
  if (!rawPath || !path.isAbsolute(rawPath)) {
    return { success: false, error: t('路径无效') }
  }
  const dirPath = path.resolve(rawPath)
  if (!(await canAccessFolder(dirPath))) {
    return { success: false, error: t('文件夹路径未授权，请重新选择') }
  }
  try {
    const stat = await fs.promises.stat(dirPath)
    if (!stat.isDirectory()) return { success: false, error: t('不是目录') }
    rememberSessionFolder(dirPath)
    const { tree, truncated } = await buildDirectoryTree(dirPath)
    return {
      success: true,
      path: dirPath,
      name: path.basename(dirPath) || dirPath,
      tree,
      truncated,
      folders: (await loadStore()).folders
    }
  } catch (error) {
    log.warn('读取 Markdown 目录失败:', error.message)
    return { success: false, error: t('读取目录失败') }
  }
}

async function readDocument(rawPath) {
  if (!rawPath || !path.isAbsolute(rawPath)) {
    return { success: false, error: t('路径无效') }
  }
  const filePath = path.resolve(rawPath)
  if (!(await canAccessDocument(filePath))) {
    return { success: false, error: t('文件路径未授权，请重新选择') }
  }
  try {
    const stat = await fs.promises.stat(filePath)
    if (!stat.isFile()) return { success: false, error: t('不是文件') }
    if (stat.size > MAX_BYTES) {
      return { success: false, error: t('文件超过 {size}MB，无法打开', { size: Math.round(MAX_BYTES / 1024 / 1024) }) }
    }
    const content = await fs.promises.readFile(filePath, 'utf8')
    const list = await rememberRecent(filePath)
    return {
      success: true,
      path: filePath,
      name: path.basename(filePath),
      content,
      mtimeMs: stat.mtimeMs,
      recents: list
    }
  } catch (error) {
    if (error?.code === 'ENOENT') await forgetRecent(filePath)
    log.warn('读取 Markdown 文件失败:', error.message)
    return { success: false, error: t('读取文件失败') }
  }
}

async function writeDocument(rawPath, content) {
  const filePath = path.resolve(rawPath)
  try {
    await fs.promises.mkdir(path.dirname(filePath), { recursive: true })
    await writeFileAtomic(filePath, content, 'utf8')
    const stat = await fs.promises.stat(filePath)
    const current = (await loadStore()).documents
    const list = current[0]?.path === filePath ? current : await rememberRecent(filePath)
    return { success: true, path: filePath, name: path.basename(filePath), mtimeMs: stat.mtimeMs, recents: list }
  } catch (error) {
    log.error('保存 Markdown 文件失败:', error.message)
    return { success: false, error: t('保存失败') }
  }
}

export async function listMarkdownRecents() {
  const current = await loadStore()
  return { recents: current.documents, folders: current.folders }
}

export async function clearMarkdownRecents() {
  const current = await loadStore()
  for (const item of current.documents) grantFilePath(item.path)
  for (const item of current.folders) rememberSessionFolder(item.path)
  current.documents = []
  current.folders = []
  await persistRecents()
  return { success: true, recents: [], folders: [] }
}

export async function openMarkdownDocument(parentWindow) {
  const result = await dialog.showOpenDialog(parentWindow, {
    title: t('打开 Markdown 文件'),
    properties: ['openFile'],
    filters: [
      { name: t('Markdown 文件'), extensions: ['md', 'markdown', 'mdown', 'txt'] },
      { name: t('所有文件'), extensions: ['*'] }
    ]
  })
  if (result.canceled || !result.filePaths?.length) {
    const current = await loadStore()
    return { canceled: true, recents: current.documents, folders: current.folders }
  }
  const filePath = result.filePaths[0]
  grantFilePath(filePath)
  return { canceled: false, ...(await readDocument(filePath)) }
}

export async function openMarkdownDirectory(parentWindow) {
  const result = await dialog.showOpenDialog(parentWindow, {
    title: t('打开 Markdown 文件夹'),
    properties: ['openDirectory']
  })
  if (result.canceled || !result.filePaths?.length) {
    return { canceled: true, folders: (await loadStore()).folders }
  }
  const dirPath = result.filePaths[0]
  grantFilePath(dirPath)
  await rememberRecentFolder(dirPath)
  return { canceled: false, ...(await readDirectoryTree(dirPath)) }
}

export async function readMarkdownDirectory(rawPath) {
  return readDirectoryTree(normalizePathInput(rawPath))
}

export async function readMarkdownDocument(rawPath) {
  return readDocument(normalizePathInput(rawPath))
}

export async function saveMarkdownDocument(payload: any = {}) {
  const rawPath = normalizePathInput(payload.path)
  if (!rawPath || !path.isAbsolute(rawPath)) {
    return { success: false, error: t('路径无效') }
  }
  if (typeof payload.content !== 'string') {
    return { success: false, error: t('保存失败') }
  }
  const filePath = path.resolve(rawPath)
  if (!(await canAccessDocument(filePath))) {
    return { success: false, error: t('文件路径未授权，请重新选择') }
  }
  return writeDocument(filePath, payload.content)
}

export async function saveMarkdownDocumentAs({ defaultPath, content, parentWindow } = {}) {
  if (typeof content !== 'string') {
    return { success: false, error: t('保存失败') }
  }
  const fallback = typeof defaultPath === 'string' && defaultPath.trim() ? path.resolve(defaultPath.trim()) : ''
  const result = await dialog.showSaveDialog(parentWindow, {
    title: t('保存 Markdown 文件'),
    defaultPath: fallback || 'untitled.md',
    filters: [{ name: t('Markdown 文件'), extensions: ['md'] }]
  })
  if (result.canceled || !result.filePath) return { canceled: true }
  grantFilePath(result.filePath)
  const saved = await writeDocument(result.filePath, content)
  return { canceled: false, ...saved }
}
