// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { getStorage } from './index'
import {
  clampLimit,
  countRows,
  createWriteQueue,
  insertStatement,
  makeId,
  queryPage,
  retentionStatement
} from './repositoryKit'
import { TABLE_COLUMNS } from './tableCatalog'

const MAX_PAGE_SIZE = 100
const RETENTION_COUNT = 200
const NOTIFICATION_COLUMNS = TABLE_COLUMNS.notifications

const enqueue = createWriteQueue()

function rowToNotification(row) {
  return {
    id: row.id,
    kind: row.kind || '',
    level: row.level || 'info',
    title: row.title || '',
    body: row.body || '',
    target: row.target || '',
    read: Number(row.read) === 1,
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0
  }
}

export async function addNotification(entry) {
  if (!entry || typeof entry !== 'object') return null
  const now = Date.now()
  const record = {
    id: String(entry.id || makeId('ntf')),
    kind: String(entry.kind || '').slice(0, 60),
    level: String(entry.level || 'info'),
    title: String(entry.title || '').slice(0, 200),
    body: String(entry.body || '').slice(0, 2000),
    target: String(entry.target || '').slice(0, 500),
    read: entry.read === true ? 1 : 0,
    created_at: Number(entry.createdAt) || now,
    updated_at: now
  }
  return enqueue(async () => {
    const db = await getStorage()
    const statement = insertStatement('notifications', record, NOTIFICATION_COLUMNS)
    await db.run(statement.sql, statement.params)
    const prune = retentionStatement('notifications', { orderBy: 'created_at DESC, id DESC', limit: RETENTION_COUNT })
    await db.run(prune.sql, prune.params)
    return rowToNotification(record)
  })
}

export async function listNotifications({ limit, offset } = {}) {
  const db = await getStorage()
  const size = clampLimit(limit, 30, MAX_PAGE_SIZE)
  const start = Math.max(0, Math.floor(Number(offset)) || 0)
  const [page, unread] = await Promise.all([
    queryPage(db, {
      table: 'notifications',
      orderBy: 'created_at DESC, id DESC',
      size,
      start,
      mapRow: rowToNotification
    }),
    countRows(db, 'notifications', 'WHERE read = 0')
  ])
  return { items: page.items, total: page.total, unread, hasMore: page.hasMore }
}

export async function unreadNotificationCount() {
  const db = await getStorage()
  return countRows(db, 'notifications', 'WHERE read = 0')
}

export async function markNotificationsRead(ids) {
  return enqueue(async () => {
    const db = await getStorage()
    const now = Date.now()
    if (Array.isArray(ids) && ids.length > 0) {
      const list = ids.map((id) => String(id)).filter(Boolean)
      if (!list.length) return false
      const placeholders = list.map(() => '?').join(', ')
      await db.run(`UPDATE notifications SET read = 1, updated_at = ? WHERE id IN (${placeholders})`, [now, ...list])
      return true
    }
    await db.run('UPDATE notifications SET read = 1, updated_at = ? WHERE read = 0', [now])
    return true
  })
}

export async function clearNotifications() {
  return enqueue(async () => {
    const db = await getStorage()
    await db.run('DELETE FROM notifications', [])
    return true
  })
}
