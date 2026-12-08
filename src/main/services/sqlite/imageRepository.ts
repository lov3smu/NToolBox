// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { getStorage } from './index'
import {
  countRows,
  createWriteQueue,
  insertStatement,
  queryPage,
  resolvePage,
  retentionStatement
} from './repositoryKit'
import { TABLE_COLUMNS } from './tableCatalog'

export const IMAGE_HISTORY_PAGE_SIZE = 40
const MAX_PAGE_SIZE = 200
const IMAGE_COLUMNS = TABLE_COLUMNS.image_uploads

const enqueue = createWriteQueue()

function toRow(record) {
  const uploadedAt = Number(record.uploadedAt) || 0
  const now = Date.now()
  return {
    id: String(record.id || ''),
    name: typeof record.name === 'string' ? record.name : '',
    url: typeof record.url === 'string' ? record.url : '',
    provider: typeof record.provider === 'string' ? record.provider : '',
    provider_name: typeof record.providerName === 'string' ? record.providerName : '',
    size: Number(record.size) || 0,
    uploaded_at: uploadedAt,
    created_at: Number(record.createdAt) || uploadedAt || now,
    updated_at: Number(record.updatedAt) || uploadedAt || now
  }
}

function fromRow(row) {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    provider: row.provider,
    providerName: row.provider_name,
    size: Number(row.size) || 0,
    uploadedAt: Number(row.uploaded_at) || 0
  }
}

function pruneStatement(retentionLimit) {
  return retentionStatement('image_uploads', {
    orderBy: 'uploaded_at DESC, id DESC',
    limit: Math.max(1, Math.floor(Number(retentionLimit)) || 1)
  })
}

export async function listImageUploads({ limit, offset } = {}) {
  const db = await getStorage()
  const { size, start } = resolvePage(limit, offset, IMAGE_HISTORY_PAGE_SIZE, MAX_PAGE_SIZE)
  return queryPage(db, {
    table: 'image_uploads',
    orderBy: 'uploaded_at DESC, id DESC',
    size,
    start,
    mapRow: fromRow
  })
}

export async function countImageUploads() {
  const db = await getStorage()
  return countRows(db, 'image_uploads')
}

export async function addImageUploads(records, retentionLimit) {
  const list = Array.isArray(records) ? records.filter((item) => item && item.id) : []
  if (!list.length) return 0
  return enqueue(async () => {
    const db = await getStorage()
    const statements = list.map((record) => insertStatement('image_uploads', toRow(record), IMAGE_COLUMNS))
    if (retentionLimit) statements.push(pruneStatement(retentionLimit))
    await db.transaction(statements)
    return list.length
  })
}

export async function importImageUploads(records, retentionLimit) {
  const list = Array.isArray(records) ? records.filter((item) => item && item.id && item.url) : []
  if (!list.length) return 0
  return enqueue(async () => {
    const db = await getStorage()
    const statements = list.map((record) =>
      insertStatement('image_uploads', toRow(record), IMAGE_COLUMNS, { mode: 'ignore' })
    )
    if (retentionLimit) statements.push(pruneStatement(retentionLimit))
    await db.transaction(statements)
    return list.length
  })
}

export async function pruneImageUploads(retentionLimit) {
  if (!retentionLimit) return
  const db = await getStorage()
  const statement = pruneStatement(retentionLimit)
  await db.run(statement.sql, statement.params)
}

export async function removeImageUpload(id) {
  const uploadId = String(id || '')
  if (!uploadId) return false
  return enqueue(async () => {
    const db = await getStorage()
    await db.run('DELETE FROM image_uploads WHERE id = ?', [uploadId])
    return true
  })
}

export async function clearImageUploads() {
  return enqueue(async () => {
    const db = await getStorage()
    await db.run('DELETE FROM image_uploads')
    return true
  })
}
