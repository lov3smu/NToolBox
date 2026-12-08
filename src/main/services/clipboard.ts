// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { app, clipboard, nativeImage, BrowserWindow } from 'electron'
import path from 'path'
import fs from 'fs'
import { createHash, randomUUID } from 'crypto'
import { log } from '../utils'
import { emitAutomationEvent } from './automation/index'
import { IPC_EVENTS } from '../../shared/ipc'
import { normalizeClipboardHistoryConfig } from '../../shared/clipboardSettings'
import { getConfig } from './config'
import { imageFilePathsFromText } from './clipboardPaths'
import { mergeHistoryEntry, normalizeStoredHistory, trimHistory } from './clipboardHistory'
import {
  clearClipboardEntries,
  getClipboardPausedState,
  listClipboardEntries,
  loadClipboardEntries,
  pruneClipboardEntries,
  removeClipboardEntry as removeClipboardEntryRow,
  replaceClipboardEntries,
  saveClipboardEntry,
  setClipboardPausedState
} from './sqlite/clipboardRepository'

const POLL_INTERVAL = 800
const SAVE_DELAY = 500
const SENSITIVE_CLEAR_DELAY = 30 * 1000
const MAX_TEXT_LENGTH = 200000
const MAX_IMAGE_BYTES = 2 * 1024 * 1024
const IMAGE_DIR_NAME = 'clipboard-images'
const THUMBNAIL_WIDTH = 320

let entries: any[] = []
let paused = false
let initialized = false
let pollTimer = null
let saveTimer = null
let sensitiveClearTimer = null
let polling = false
let lastSignature = ''
let staleHistoryRemoved = false
let dirtyIds = new Set<any>()
let removedIds = new Set<any>()

function getHistoryPath() {
  return path.join(app.getPath('userData'), 'clipboard-history.json')
}

function getImageDir() {
  return path.join(app.getPath('userData'), IMAGE_DIR_NAME)
}

function isManagedImagePath(imagePath) {
  if (typeof imagePath !== 'string' || !imagePath) return false
  return path.dirname(imagePath) === getImageDir()
}

async function writeImageFile(id, buffer) {
  const dir = getImageDir()
  await fs.promises.mkdir(dir, { recursive: true })
  const target = path.join(dir, `${id}.png`)
  await fs.promises.writeFile(target, buffer)
  if (process.platform !== 'win32') await fs.promises.chmod(target, 0o600).catch(() => {})
  return target
}

async function removeImageFile(imagePath) {
  if (!isManagedImagePath(imagePath)) return
  try {
    await fs.promises.rm(imagePath, { force: true })
  } catch (error) {
    log.warn('删除剪贴板图片失败:', error.message)
  }
}

async function collectOrphanImages() {
  try {
    const dir = getImageDir()
    const files = await fs.promises.readdir(dir).catch(() => [])
    const keep = new Set(
      entries
        .filter((entry) => entry.type === 'image' && entry.imagePath)
        .map((entry) => path.basename(entry.imagePath))
    )
    for (const file of files) {
      if (!file.endsWith('.png') || keep.has(file)) continue
      await fs.promises.rm(path.join(dir, file), { force: true })
    }
  } catch (error) {
    log.warn('清理剪贴板图片失败:', error.message)
  }
}

function clipboardSettings() {
  return normalizeClipboardHistoryConfig(getConfig()?.clipboard_history)
}

function historyLimit() {
  return clipboardSettings().max_entries
}

async function removeHistoryFile() {
  try {
    await fs.promises.rm(getHistoryPath(), { force: true })
  } catch (error) {
    log.warn('删除剪贴板历史文件失败:', error.message)
  }
}

async function syncPersistenceState(settings) {
  if (settings.persist) {
    if (staleHistoryRemoved) {
      staleHistoryRemoved = false
      await persistAll()
    }
  } else if (!staleHistoryRemoved) {
    await clearClipboardEntries().catch(() => {})
    await removeHistoryFile()
    staleHistoryRemoved = true
  }
}

function digest(kind, data) {
  return createHash('sha256').update(kind).update('\0').update(data).digest('hex')
}

function publicEntry(entry) {
  return {
    id: entry.id,
    type: entry.type,
    ...(entry.type === 'text'
      ? { text: entry.text }
      : {
          ...(entry.imagePath ? { imagePath: entry.imagePath } : {}),
          ...(entry.thumbnail ? { thumbnail: entry.thumbnail } : {}),
          ...(entry.image ? { image: entry.image } : {}),
          imageBytes: Number(entry.imageBytes) || 0
        }),
    pinned: entry.pinned,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt
  }
}

export function getClipboardState() {
  return { entries: entries.map(publicEntry), paused }
}

export function readClipboardText() {
  try {
    return { success: true, text: clipboard.readText() }
  } catch (error) {
    return { success: false, text: '', error: error.message }
  }
}

export function writeSensitiveClipboardText(text) {
  if (typeof text !== 'string' || !text) return false
  try {
    clipboard.writeText(text)
  } catch (error) {
    log.warn('写入敏感剪贴板失败:', error.message)
    return false
  }

  const fingerprint = digest('text', text)
  lastSignature = fingerprint
  clearTimeout(sensitiveClearTimer)
  sensitiveClearTimer = setTimeout(() => {
    sensitiveClearTimer = null
    try {
      const current = clipboard.readText()
      if (current && digest('text', current) === fingerprint) {
        clipboard.clear()
        lastSignature = ''
      }
    } catch (error) {
      log.warn('清理敏感剪贴板失败:', error.message)
    }
  }, SENSITIVE_CLEAR_DELAY)
  sensitiveClearTimer.unref?.()
  return true
}

function broadcast() {
  const state = getClipboardState()
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(IPC_EVENTS.clipboardChanged, state)
  }
}

async function persistAll() {
  const settings = clipboardSettings()
  if (!settings.persist) return
  dirtyIds = new Set<any>()
  removedIds = new Set<any>()
  try {
    await replaceClipboardEntries(entries, settings.max_entries)
    await setClipboardPausedState(paused)
  } catch (error) {
    log.warn('保存剪贴板历史失败:', error.message)
  }
}

async function flushPersistence() {
  const settings = clipboardSettings()
  if (!settings.persist) {
    await clearClipboardEntries().catch(() => {})
    await removeHistoryFile()
    return
  }

  const changed = entries.filter((entry) => dirtyIds.has(entry.id))
  const removed = [...removedIds]
  dirtyIds = new Set<any>()
  removedIds = new Set<any>()
  try {
    for (const entry of changed) await saveClipboardEntry(entry)
    for (const id of removed) await removeClipboardEntryRow(id)
    await pruneClipboardEntries(settings.max_entries)
    await setClipboardPausedState(paused)
  } catch (error) {
    log.warn('保存剪贴板历史失败:', error.message)
  }
}

function persistSoon() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    void flushPersistence()
  }, SAVE_DELAY)
}

async function migrateLegacyHistory(settings) {
  let raw
  try {
    raw = JSON.parse(await fs.promises.readFile(getHistoryPath(), 'utf8'))
  } catch (error) {
    if (error.code !== 'ENOENT') log.warn('读取剪贴板历史失败:', error.message)
    return
  }
  try {
    const existing = await listClipboardEntries({ limit: 1 })
    if (existing.total === 0) {
      const stored = normalizeStoredHistory(raw, settings.max_entries)
      await materializeStoredImages(stored.entries)
      await replaceClipboardEntries(stored.entries, settings.max_entries)
      await setClipboardPausedState(stored.paused)
    }
    await removeHistoryFile()
  } catch (error) {
    log.warn('迁移剪贴板历史失败:', error.message)
  }
}

function updateEntries(next) {
  const previous = new Map(entries.map((entry) => [entry.id, entry]))
  const nextIds = new Set<any>()
  for (const entry of next) {
    nextIds.add(entry.id)
    if (previous.get(entry.id) !== entry) dirtyIds.add(entry.id)
  }
  for (const entry of entries) {
    if (!nextIds.has(entry.id)) {
      removedIds.add(entry.id)
      if (entry.type === 'image') void removeImageFile(entry.imagePath)
    }
  }
  entries = next
  persistSoon()
  broadcast()
}

function readClipboardImage() {
  const formats = clipboard.availableFormats()
  const imageFormat = formats.find((format) => /^image\//i.test(format) || /png|tiff|jpe?g/i.test(format))
  if (!imageFormat) return null

  const buffer = clipboard.readBuffer(imageFormat)
  if (!buffer || buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) return null

  return {
    type: 'image',
    buffer,
    fingerprint: digest('image', buffer),
    size: buffer.length
  }
}

async function readImageFile(filePath) {
  try {
    const stat = await fs.promises.stat(filePath)
    if (!stat.isFile() || stat.size === 0 || stat.size > MAX_IMAGE_BYTES) return null

    const buffer = await fs.promises.readFile(filePath)
    if (buffer.length === 0) return null

    return {
      type: 'image',
      buffer,
      fingerprint: digest('image', buffer),
      size: buffer.length
    }
  } catch {
    return null
  }
}

// PNG 编码开销大，只在指纹变化后才执行，避免每轮轮询阻塞主线程
function prepareImageSnapshot(snapshot) {
  const image = nativeImage.createFromBuffer(snapshot.buffer)
  if (image.isEmpty()) return null
  const png = image.toPNG()
  const size = image.getSize()
  const thumbnailImage =
    size.width > THUMBNAIL_WIDTH ? image.resize({ width: THUMBNAIL_WIDTH, quality: 'good' }) : image
  return {
    ...snapshot,
    pngBuffer: png,
    imageBytes: png.length || snapshot.size,
    thumbnail: thumbnailImage.isEmpty() ? image.toDataURL() : thumbnailImage.toDataURL()
  }
}

async function readCurrentSnapshots() {
  const snapshots: any[] = []
  const text = clipboard.readText()
  if (text && text.length <= MAX_TEXT_LENGTH) {
    snapshots.push({ type: 'text', text, fingerprint: digest('text', text), size: text.length })
  }

  const clipboardImage = readClipboardImage()
  if (clipboardImage) snapshots.push(clipboardImage)

  // 复制图片文件时，剪贴板往往只有文件路径，需要按路径读取图片内容
  if (!clipboardImage && text) {
    for (const filePath of imageFilePathsFromText(text)) {
      const fileImage = await readImageFile(filePath)
      if (fileImage) {
        snapshots.push(fileImage)
        break
      }
    }
  }

  return snapshots
}

function snapshotSignature(snapshots) {
  return snapshots
    .map((snapshot) => snapshot.fingerprint)
    .sort()
    .join('|')
}

function toHistoryEntry(snapshot, now) {
  const base = {
    id: randomUUID(),
    fingerprint: snapshot.fingerprint,
    pinned: false,
    createdAt: now,
    updatedAt: now
  }
  return snapshot.type === 'image'
    ? {
        ...base,
        type: 'image',
        imagePath: '',
        thumbnail: snapshot.thumbnail,
        imageBytes: snapshot.imageBytes
      }
    : { ...base, type: 'text', text: snapshot.text }
}

async function materializeStoredImages(list) {
  let changed = false
  for (const entry of list) {
    if (entry.type !== 'image' || entry.imagePath) continue
    if (typeof entry.image !== 'string' || !entry.image.startsWith('data:image/')) continue
    const image = nativeImage.createFromDataURL(entry.image)
    if (image.isEmpty()) continue
    try {
      const png = image.toPNG()
      entry.imagePath = await writeImageFile(entry.id, png)
      entry.imageBytes = png.length || Number(entry.imageBytes) || 0
      entry.thumbnail = entry.thumbnail || entry.image
      delete entry.image
      dirtyIds.add(entry.id)
      changed = true
    } catch (error) {
      log.warn('迁移剪贴板图片失败:', error.message)
    }
  }
  return changed
}

async function pollClipboard() {
  if (paused || polling) return
  polling = true

  try {
    const settings = clipboardSettings()
    await syncPersistenceState(settings)
    const snapshots = await readCurrentSnapshots()
    let next = entries.length > settings.max_entries ? trimHistory(entries, settings.max_entries) : entries

    if (snapshots.length === 0) {
      lastSignature = ''
      if (next !== entries) updateEntries(next)
      return
    }

    const signature = snapshotSignature(snapshots)
    if (signature === lastSignature) {
      if (next !== entries) updateEntries(next)
      return
    }
    lastSignature = signature

    const now = Date.now()
    for (const snapshot of snapshots) {
      const resolved = snapshot.type === 'image' ? prepareImageSnapshot(snapshot) : snapshot
      if (!resolved) continue
      if (resolved.type === 'image') {
        const existing = next.find((entry) => entry.fingerprint === resolved.fingerprint)
        if (existing) {
          next = mergeHistoryEntry(next, { ...existing, updatedAt: now }, settings.max_entries)
          continue
        }
      }
      const entry = toHistoryEntry(resolved, now)
      if (entry.type === 'image') {
        try {
          entry.imagePath = await writeImageFile(entry.id, resolved.pngBuffer)
        } catch (error) {
          log.warn('保存剪贴板图片失败:', error.message)
          continue
        }
      }
      const merged = mergeHistoryEntry(next, entry, settings.max_entries)
      if (entry.type === 'image' && !merged.includes(entry)) void removeImageFile(entry.imagePath)
      next = merged
    }
    if (next !== entries) updateEntries(next)
    const textSnapshot = snapshots.find((snapshot) => snapshot.type === 'text')
    void emitAutomationEvent('clipboard.changed', {
      text: textSnapshot?.text || '',
      kind: textSnapshot ? 'text' : 'image',
      size: textSnapshot?.size || snapshots[0]?.size || 0
    })
  } catch (error) {
    log.warn('读取剪贴板失败:', error.message)
  } finally {
    polling = false
  }
}

export async function initClipboardHistory() {
  if (initialized) return
  initialized = true

  const settings = clipboardSettings()
  let historyReady = !settings.persist
  if (settings.persist) {
    await migrateLegacyHistory(settings)
    try {
      const stored = await loadClipboardEntries(settings.max_entries)
      const trimmed = trimHistory(stored, settings.max_entries)
      const keptIds = new Set(trimmed.map((entry) => entry.id))
      for (const entry of stored) {
        if (!keptIds.has(entry.id)) {
          removedIds.add(entry.id)
          if (entry.type === 'image') void removeImageFile(entry.imagePath)
        }
      }
      await materializeStoredImages(trimmed)
      entries = trimmed
      paused = await getClipboardPausedState()
      historyReady = true
      if (removedIds.size || dirtyIds.size) void flushPersistence()
    } catch (error) {
      log.warn('读取剪贴板历史失败:', error.message)
    }
  } else {
    await syncPersistenceState(settings)
  }
  // 读取失败时不做孤儿清理，避免误删仍被数据库引用的图片文件
  if (historyReady) await collectOrphanImages()

  pollTimer = setInterval(pollClipboard, POLL_INTERVAL)
  pollTimer.unref?.()
}

export function stopClipboardHistory() {
  if (!initialized) return
  initialized = false
  clearInterval(pollTimer)
  pollTimer = null
  clearTimeout(saveTimer)
  saveTimer = null
  clearTimeout(sensitiveClearTimer)
  sensitiveClearTimer = null
  void flushPersistence()
}

export function copyClipboardEntry(id) {
  const entry = entries.find((item) => item.id === id)
  if (!entry) return false

  if (entry.type === 'image') {
    const image = entry.imagePath
      ? nativeImage.createFromPath(entry.imagePath)
      : nativeImage.createFromDataURL(entry.image)
    if (!image || image.isEmpty()) return false
    clipboard.writeImage(image)
  } else {
    clipboard.writeText(entry.text)
  }

  lastSignature = entry.fingerprint
  updateEntries(mergeHistoryEntry(entries, { ...entry, updatedAt: Date.now() }, historyLimit()))
  return true
}

export function removeClipboardEntry(id) {
  if (typeof id !== 'string') return false
  const next = entries.filter((entry) => entry.id !== id)
  if (next.length === entries.length) return false
  updateEntries(next)
  return true
}

export function toggleClipboardPin(id) {
  const entry = entries.find((item) => item.id === id)
  if (!entry) return false
  updateEntries(entries.map((item) => (item.id === id ? { ...item, pinned: !item.pinned } : item)))
  return true
}

export async function clearClipboardHistory() {
  lastSignature = snapshotSignature(await readCurrentSnapshots())
  updateEntries([])
  return true
}

export function setClipboardPaused(value) {
  paused = Boolean(value)
  updateEntries(entries)
  return paused
}
