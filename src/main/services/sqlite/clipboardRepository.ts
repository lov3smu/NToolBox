import { getStorage } from './index'
import {
  createWriteQueue,
  getAppStateValue,
  insertStatement,
  parseJsonObject,
  queryPage,
  resolvePage,
  retentionStatement,
  setAppStateValue
} from './repositoryKit'
import { TABLE_COLUMNS } from './tableCatalog'

const DEFAULT_PAGE_SIZE = 300
const PAUSED_KEY = 'clipboard.paused'
const ENTRY_COLUMNS = TABLE_COLUMNS.clipboard_history

const enqueue = createWriteQueue()

function entryRow(entry) {
  const type = entry.type === 'image' ? 'image' : 'text'
  const content = type === 'image' ? '' : String(entry.text || '')
  const createdAt = Number(entry.createdAt) || 0
  const updatedAt = Number(entry.updatedAt) || createdAt || Date.now()
  const imageBytes = Number(entry.imageBytes) || 0
  return {
    id: String(entry.id),
    payload: JSON.stringify({
      type,
      fingerprint: String(entry.fingerprint || ''),
      ...(type === 'image'
        ? {
            imagePath: String(entry.imagePath || ''),
            thumbnail: String(entry.thumbnail || ''),
            imageBytes,
            ...(!entry.imagePath && entry.image ? { image: String(entry.image) } : {})
          }
        : { text: content }),
      createdAt,
      updatedAt
    }),
    preview: type === 'text' ? content.replace(/\s+/g, ' ').trim().slice(0, 200) : '',
    pinned: entry.pinned === true ? 1 : 0,
    size: type === 'image' ? imageBytes || (typeof entry.image === 'string' ? entry.image.length : 0) : content.length,
    created_at: createdAt || updatedAt,
    updated_at: updatedAt
  }
}

function rowToEntry(row) {
  const payload = parseJsonObject(row.payload)
  const type = payload.type === 'image' ? 'image' : 'text'
  return {
    id: row.id,
    type,
    ...(type === 'image'
      ? {
          imagePath: String(payload.imagePath || ''),
          thumbnail: String(payload.thumbnail || ''),
          imageBytes: Number(payload.imageBytes) || 0,
          ...(!payload.imagePath && payload.image ? { image: String(payload.image) } : {})
        }
      : { text: String(payload.text || '') }),
    fingerprint: String(payload.fingerprint || ''),
    pinned: Number(row.pinned) === 1,
    createdAt: Number(payload.createdAt) || 0,
    updatedAt: Number(payload.updatedAt) || Number(row.updated_at) || Number(payload.createdAt) || 0
  }
}

function pruneStatement(keep) {
  return retentionStatement('clipboard_history', {
    orderBy: 'updated_at DESC, id DESC',
    filter: 'pinned = 0',
    limit: keep
  })
}

export async function listClipboardEntries({ limit, offset }: any = {}) {
  const db = await getStorage()
  // 仅省略 limit 时使用默认页大小；显式 limit 不再被 300 截断，以支持用户配置更大的保留条数
  const { size, start } = resolvePage(limit, offset, DEFAULT_PAGE_SIZE, Number.MAX_SAFE_INTEGER)
  return queryPage(db, {
    table: 'clipboard_history',
    orderBy: 'updated_at DESC, id DESC',
    size,
    start,
    mapRow: rowToEntry
  })
}

export async function loadClipboardEntries(limit) {
  const page = await listClipboardEntries({ limit })
  return page.items
}

export async function saveClipboardEntry(entry) {
  if (!entry || !entry.id) return false
  const statement = insertStatement('clipboard_history', entryRow(entry), ENTRY_COLUMNS, { conflict: 'id' })
  return enqueue(async () => {
    const db = await getStorage()
    await db.run(statement.sql, statement.params)
    return true
  })
}

export async function removeClipboardEntry(id) {
  const entryId = String(id || '')
  if (!entryId) return false
  return enqueue(async () => {
    const db = await getStorage()
    await db.run('DELETE FROM clipboard_history WHERE id = ?', [entryId])
    return true
  })
}

export async function clearClipboardEntries() {
  return enqueue(async () => {
    const db = await getStorage()
    await db.run('DELETE FROM clipboard_history')
    return true
  })
}

// 置顶条目不计入保留条数，与内存中的 trimHistory 语义保持一致
export async function pruneClipboardEntries(retentionLimit) {
  const limit = Math.max(1, Math.floor(Number(retentionLimit)) || 120)
  return enqueue(async () => {
    const db = await getStorage()
    const pinnedRow = await db.get('SELECT COUNT(*) AS total FROM clipboard_history WHERE pinned = 1')
    const pinned = Number(pinnedRow?.total) || 0
    const statement = pruneStatement(Math.max(0, limit - pinned))
    await db.run(statement.sql, statement.params)
    return true
  })
}

export async function pruneClipboardEntriesBefore(cutoff) {
  const threshold = Number(cutoff)
  if (!Number.isFinite(threshold)) return 0
  return enqueue(async () => {
    const db = await getStorage()
    const result: any = await db.run('DELETE FROM clipboard_history WHERE pinned = 0 AND updated_at < ?', [threshold])
    return Number(result?.changes) || 0
  })
}

export async function replaceClipboardEntries(entries, retentionLimit) {
  const list = Array.isArray(entries) ? entries.filter((entry) => entry && entry.id) : []
  const limit = Math.max(1, Math.floor(Number(retentionLimit)) || 120)
  const pinned = list.filter((entry) => entry.pinned === true).length
  const keep = Math.max(0, limit - pinned)
  return enqueue(async () => {
    const db = await getStorage()
    await db.transaction([
      { type: 'run', sql: 'DELETE FROM clipboard_history', params: [] },
      ...list.map((entry) => insertStatement('clipboard_history', entryRow(entry), ENTRY_COLUMNS, { mode: 'replace' })),
      pruneStatement(keep)
    ])
    return list.length
  })
}

export async function getClipboardPausedState() {
  const db = await getStorage()
  const value = await getAppStateValue(db, PAUSED_KEY)
  return value === '1'
}

export async function setClipboardPausedState(value) {
  const paused = value === true ? '1' : '0'
  return enqueue(async () => {
    const db = await getStorage()
    await setAppStateValue(db, PAUSED_KEY, paused)
    return true
  })
}
