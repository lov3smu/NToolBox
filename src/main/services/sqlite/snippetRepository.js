import { STAGING_LIMITS } from '../../../shared/staging.js'
import { CLIPBOARD_SNIPPET_LIMITS } from '../../../shared/clipboardSnippets.js'
import { getStorage } from './index.js'
import { createWriteQueue, insertStatement } from './repositoryKit.js'
import { TABLE_COLUMNS } from './tableCatalog.js'

const KIND_LIMITS = {
  staging: STAGING_LIMITS.max,
  'clipboard-snippet': CLIPBOARD_SNIPPET_LIMITS.max
}
const SNIPPET_COLUMNS = TABLE_COLUMNS.user_snippets
const TEXT_LIMIT = Math.max(STAGING_LIMITS.textLength, CLIPBOARD_SNIPPET_LIMITS.textLength)

const enqueue = createWriteQueue()

function kindLimit(kind) {
  return Object.prototype.hasOwnProperty.call(KIND_LIMITS, kind) ? KIND_LIMITS[kind] : 0
}

function rowToSnippet(row) {
  return {
    id: row.id,
    title: row.title || '',
    text: row.text || '',
    pinned: Number(row.pinned) === 1,
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0
  }
}

export async function loadUserSnippets(kind) {
  const limit = kindLimit(kind)
  if (!limit) return []
  const db = await getStorage()
  const rows = await db.all(
    'SELECT * FROM user_snippets WHERE kind = ? ORDER BY pinned DESC, updated_at DESC, id ASC LIMIT ?',
    [kind, limit]
  )
  return (rows || []).map(rowToSnippet)
}

export async function replaceUserSnippets(kind, items) {
  const limit = kindLimit(kind)
  if (!limit) return { success: false, count: 0 }
  const list = (Array.isArray(items) ? items : [])
    .filter((item) => item && typeof item === 'object' && typeof item.id === 'string' && item.id)
    .slice(0, limit)
  return enqueue(async () => {
    const db = await getStorage()
    const statements = [{ type: 'run', sql: 'DELETE FROM user_snippets WHERE kind = ?', params: [kind] }]
    const now = Date.now()
    for (const item of list) {
      const createdAt = Number(item.createdAt) > 0 ? Number(item.createdAt) : now
      const row = {
        kind,
        id: item.id.slice(0, 120),
        title: String(item.title || '').slice(0, 120),
        text: String(item.text || '').slice(0, TEXT_LIMIT),
        pinned: item.pinned === true ? 1 : 0,
        created_at: createdAt,
        updated_at: Number(item.updatedAt) > 0 ? Number(item.updatedAt) : createdAt
      }
      statements.push(insertStatement('user_snippets', row, SNIPPET_COLUMNS))
    }
    await db.transaction(statements)
    return { success: true, count: list.length }
  })
}
