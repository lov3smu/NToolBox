import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { getDatabasePath, getStorage } from './sqlite/index'
import { t } from './i18n'

const HIDDEN_TABLE_PATTERN = /^(sqlite_|.+_fts_)/
const CLIPBOARD_IMAGE_DIR = 'clipboard-images'

async function fileSize(filePath) {
  try {
    const stat = await fs.promises.stat(filePath)
    return stat.size
  } catch {
    return 0
  }
}

async function readClipboardImages() {
  const dir = path.join(app.getPath('userData'), CLIPBOARD_IMAGE_DIR)
  const files = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => [])
  let count = 0
  let bytes = 0
  for (const file of files) {
    if (!file.isFile()) continue
    count += 1
    bytes += await fileSize(path.join(dir, file.name))
  }
  return { path: dir, count, bytes }
}

async function readTableBytes(db) {
  try {
    const rows = await db.all('SELECT name, SUM(pgsize) AS bytes FROM dbstat GROUP BY name')
    return new Map(rows.map((row) => [row.name, Number(row.bytes) || 0]))
  } catch {
    return null
  }
}

async function readTables(db) {
  const rows = await db.all(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  )
  const names = rows.map((row) => row.name).filter((name) => !HIDDEN_TABLE_PATTERN.test(name))
  const sizes = await readTableBytes(db)
  const tables: any[] = []
  for (const name of names) {
    const quoted = `"${name.replace(/"/g, '""')}"`
    const countRow = await db.get(`SELECT COUNT(*) AS total FROM ${quoted}`)
    tables.push({ name, rows: Number(countRow?.total) || 0, bytes: sizes ? sizes.get(name) || 0 : null })
  }
  return tables
}

async function readSessions(db) {
  const rows = await db.all(
    `SELECT m.session_id AS id, s.title AS title, COUNT(*) AS messages,
            SUM(LENGTH(m.payload)) AS bytes, MAX(m.updated_at) AS updatedAt
     FROM chat_messages m
     LEFT JOIN chat_sessions s ON s.id = m.session_id
     GROUP BY m.session_id
     ORDER BY bytes DESC
     LIMIT 10`
  )
  return rows.map((row) => ({
    id: row.id,
    title: row.title || '',
    messages: Number(row.messages) || 0,
    bytes: Number(row.bytes) || 0,
    updatedAt: Number(row.updatedAt) || 0
  }))
}

export async function getStorageStats() {
  try {
    const db = await getStorage()
    const [pageSizeRow, pageCountRow, freeRow, tables, sessions] = await Promise.all([
      db.get('PRAGMA page_size'),
      db.get('PRAGMA page_count'),
      db.get('PRAGMA freelist_count'),
      readTables(db),
      readSessions(db)
    ])
    const databasePath = getDatabasePath()
    const [size, walSize, shmSize, clipboardImages] = await Promise.all([
      fileSize(databasePath),
      fileSize(`${databasePath}-wal`),
      fileSize(`${databasePath}-shm`),
      readClipboardImages()
    ])
    const pageSize = Number(pageSizeRow?.page_size) || 0
    const pageCount = Number(pageCountRow?.page_count) || 0
    const freePages = Number(freeRow?.freelist_count) || 0
    return {
      success: true,
      database: { path: databasePath, size, walSize, shmSize },
      clipboardImages,
      pages: { pageSize, pageCount, freePages, freeBytes: freePages * pageSize },
      tables,
      sessions,
      generatedAt: Date.now()
    }
  } catch (error) {
    return { success: false, error: t('读取存储信息失败：{p0}', { p0: error.message }) }
  }
}

export async function vacuumStorage() {
  try {
    const db = await getStorage()
    await db.exec('PRAGMA optimize')
    await db.exec('VACUUM')
    await db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    return await getStorageStats()
  } catch (error) {
    return { success: false, error: t('数据库整理失败：{p0}', { p0: error.message }) }
  }
}
