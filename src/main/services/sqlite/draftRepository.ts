// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { getStorage } from './index'
import { createWriteQueue, insertStatement, queryPage, resolvePage, retentionStatement } from './repositoryKit'
import { TABLE_COLUMNS } from './tableCatalog'

const DRAFT_KINDS = ['markdown', 'wechat', 'wechat-draft', 'json', 'yaml', 'html', 'template-email']
const MAX_PAGE_SIZE = 200
const DEFAULT_RETENTION = 200
const DRAFT_COLUMNS = TABLE_COLUMNS.drafts

const enqueue = createWriteQueue()

export function isDraftKind(kind) {
  return DRAFT_KINDS.includes(kind)
}

function rowToDraft(row) {
  return {
    id: row.id,
    title: row.title || '',
    content: row.content || '',
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0
  }
}

function draftRow(kind, draft, now = Date.now()) {
  return {
    kind,
    id: String(draft.id),
    title: String(draft.title || '').slice(0, 120),
    content: String(draft.content || ''),
    created_at: Number(draft.createdAt) || now,
    updated_at: Number(draft.updatedAt) || now
  }
}

function pruneStatement(kind, limit) {
  return retentionStatement('drafts', {
    orderBy: 'updated_at DESC, id DESC',
    filter: 'kind = ?',
    filterParams: [kind],
    limit
  })
}

export async function listDrafts(kind, { limit, offset } = {}) {
  if (!isDraftKind(kind)) return { items: [], total: 0, hasMore: false }
  const db = await getStorage()
  const { size, start } = resolvePage(limit, offset, 50, MAX_PAGE_SIZE)
  return queryPage(db, {
    table: 'drafts',
    where: 'WHERE kind = ?',
    params: [kind],
    orderBy: 'updated_at DESC, id DESC',
    size,
    start,
    mapRow: rowToDraft
  })
}

export async function saveDraft(kind, draft, retentionLimit = DEFAULT_RETENTION) {
  if (!isDraftKind(kind) || !draft || !draft.id) return false
  const limit = Math.min(2000, Math.max(1, Math.floor(Number(retentionLimit)) || DEFAULT_RETENTION))
  const row = draftRow(kind, draft)
  return enqueue(async () => {
    const db = await getStorage()
    await db.transaction([
      insertStatement('drafts', row, DRAFT_COLUMNS, {
        conflict: ['kind', 'id'],
        update: ['title', 'content', 'updated_at']
      }),
      pruneStatement(kind, limit)
    ])
    return true
  })
}

export async function removeDraft(kind, id) {
  if (!isDraftKind(kind) || !id) return false
  return enqueue(async () => {
    const db = await getStorage()
    await db.run('DELETE FROM drafts WHERE kind = ? AND id = ?', [kind, String(id)])
    return true
  })
}

export async function importDrafts(kind, drafts, retentionLimit) {
  if (!isDraftKind(kind) || !Array.isArray(drafts) || !drafts.length) return 0
  const limit = Math.max(1, Math.floor(Number(retentionLimit)) || 30)
  const list = drafts.filter((draft) => draft && draft.id)
  return enqueue(async () => {
    const db = await getStorage()
    const statements = list.map((draft) => {
      const now = Date.now()
      const createdAt = Number(draft.createdAt) || now
      const row = {
        kind,
        id: String(draft.id),
        title: String(draft.title || '').slice(0, 120),
        content: String(draft.content || ''),
        created_at: createdAt,
        updated_at: Number(draft.updatedAt) || createdAt
      }
      return insertStatement('drafts', row, DRAFT_COLUMNS, { mode: 'ignore' })
    })
    statements.push(pruneStatement(kind, limit))
    await db.transaction(statements)
    return list.length
  })
}

export async function clearDrafts(kind) {
  if (!isDraftKind(kind)) return false
  return enqueue(async () => {
    const db = await getStorage()
    await db.run('DELETE FROM drafts WHERE kind = ?', [kind])
    return true
  })
}
