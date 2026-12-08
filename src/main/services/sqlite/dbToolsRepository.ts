// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { getStorage } from './index'
import {
  createWriteQueue,
  insertStatement,
  parseJsonObject,
  queryPage,
  resolvePage,
  retentionStatement
} from './repositoryKit'
import { TABLE_COLUMNS } from './tableCatalog'

export const DB_HISTORY_PAGE_SIZE = 50
const MAX_PAGE_SIZE = 200
const HISTORY_COLUMNS = TABLE_COLUMNS.db_query_history
const SNIPPET_COLUMNS = TABLE_COLUMNS.db_sql_snippets
const FOLDER_COLUMNS = TABLE_COLUMNS.db_sql_folders
const MEMORY_COLUMNS = TABLE_COLUMNS.memory_entries

const enqueue = createWriteQueue()

function historyRow(entry) {
  const createdAt = Number(entry.createdAt) || Date.now()
  return {
    id: String(entry.id || ''),
    payload: JSON.stringify({
      sql: String(entry.sql || ''),
      connectionName: String(entry.connectionName || ''),
      database: String(entry.database || ''),
      duration: Number(entry.duration) || 0,
      success: entry.success !== false
    }),
    created_at: createdAt,
    updated_at: Number(entry.updatedAt) || createdAt
  }
}

function historyItem(row) {
  const payload = parseJsonObject(row.payload)
  return {
    id: row.id,
    sql: typeof payload.sql === 'string' ? payload.sql : '',
    connectionName: typeof payload.connectionName === 'string' ? payload.connectionName : '',
    database: typeof payload.database === 'string' ? payload.database : '',
    duration: Number(payload.duration) || 0,
    success: payload.success !== false,
    createdAt: Number(row.created_at) || 0
  }
}

function historyPruneStatement(limit) {
  return retentionStatement('db_query_history', { orderBy: 'created_at DESC, id DESC', limit })
}

export async function listDbQueryHistory({ limit, offset } = {}) {
  const db = await getStorage()
  const { size, start } = resolvePage(limit, offset, DB_HISTORY_PAGE_SIZE, MAX_PAGE_SIZE)
  return queryPage(db, {
    table: 'db_query_history',
    orderBy: 'created_at DESC, id DESC',
    size,
    start,
    mapRow: historyItem
  })
}

export async function addDbQueryHistory(entry, retentionLimit) {
  if (!entry || !entry.id || !entry.sql) return false
  const limit = Math.max(1, Math.floor(Number(retentionLimit)) || 200)
  const statement = insertStatement('db_query_history', historyRow(entry), HISTORY_COLUMNS, { conflict: 'id' })
  return enqueue(async () => {
    const db = await getStorage()
    await db.transaction([statement, historyPruneStatement(limit)])
    return true
  })
}

export async function importDbQueryHistory(records, retentionLimit) {
  const list = Array.isArray(records) ? records.filter((item) => item && item.id && item.sql) : []
  if (!list.length) return 0
  const limit = Math.max(1, Math.floor(Number(retentionLimit)) || 200)
  return enqueue(async () => {
    const db = await getStorage()
    const statements = list.map((entry) =>
      insertStatement('db_query_history', historyRow(entry), HISTORY_COLUMNS, { mode: 'ignore' })
    )
    statements.push(historyPruneStatement(limit))
    await db.transaction(statements)
    return list.length
  })
}

export async function pruneDbQueryHistory(retentionLimit) {
  const limit = Math.max(1, Math.floor(Number(retentionLimit)) || 200)
  return enqueue(async () => {
    const db = await getStorage()
    const statement = historyPruneStatement(limit)
    await db.run(statement.sql, statement.params)
    return true
  })
}

export async function removeDbQueryHistory(id) {
  const historyId = String(id || '')
  if (!historyId) return false
  return enqueue(async () => {
    const db = await getStorage()
    await db.run('DELETE FROM db_query_history WHERE id = ?', [historyId])
    return true
  })
}

export async function clearDbQueryHistory() {
  return enqueue(async () => {
    const db = await getStorage()
    await db.run('DELETE FROM db_query_history')
    return true
  })
}

function snippetPayload(entry) {
  return JSON.stringify({
    name: String(entry.name || ''),
    sql: String(entry.sql || ''),
    folder: String(entry.folder || '')
  })
}

function snippetItem(row) {
  const payload = parseJsonObject(row.payload)
  return {
    id: row.id,
    name: typeof payload.name === 'string' ? payload.name : '',
    sql: typeof payload.sql === 'string' ? payload.sql : '',
    folder: typeof payload.folder === 'string' ? payload.folder : '',
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0
  }
}

export async function listDbSnippets() {
  const db = await getStorage()
  const rows = await db.all('SELECT * FROM db_sql_snippets ORDER BY created_at DESC, id DESC')
  return rows.map(snippetItem)
}

export async function saveDbSnippet(entry) {
  if (!entry || !entry.id || !entry.sql) return false
  const now = Date.now()
  const createdAt = Number(entry.createdAt) || now
  const statement = insertStatement(
    'db_sql_snippets',
    { id: String(entry.id), payload: snippetPayload(entry), created_at: createdAt, updated_at: now },
    SNIPPET_COLUMNS,
    { conflict: 'id', update: ['payload', 'updated_at'] }
  )
  return enqueue(async () => {
    const db = await getStorage()
    await db.run(statement.sql, statement.params)
    return true
  })
}

export async function importDbSnippets(records) {
  const list = Array.isArray(records) ? records.filter((item) => item && item.id && item.sql) : []
  if (!list.length) return 0
  return enqueue(async () => {
    const db = await getStorage()
    const statements = list.map((entry) => {
      const createdAt = Number(entry.createdAt) || Date.now()
      return insertStatement(
        'db_sql_snippets',
        { id: String(entry.id), payload: snippetPayload(entry), created_at: createdAt, updated_at: createdAt },
        SNIPPET_COLUMNS,
        { mode: 'ignore' }
      )
    })
    await db.transaction(statements)
    return list.length
  })
}

export async function removeDbSnippet(id) {
  const snippetId = String(id || '')
  if (!snippetId) return false
  return enqueue(async () => {
    const db = await getStorage()
    await db.run('DELETE FROM db_sql_snippets WHERE id = ?', [snippetId])
    return true
  })
}

export async function listDbSnippetFolders() {
  const db = await getStorage()
  const rows = await db.all('SELECT name FROM db_sql_folders ORDER BY created_at ASC, name ASC')
  return rows.map((row) => row.name).filter(Boolean)
}

export async function addDbSnippetFolder(name) {
  const folder = String(name || '').trim()
  if (!folder) return false
  const now = Date.now()
  const statement = insertStatement(
    'db_sql_folders',
    { id: folder, name: folder, created_at: now, updated_at: now },
    FOLDER_COLUMNS,
    { mode: 'ignore' }
  )
  return enqueue(async () => {
    const db = await getStorage()
    await db.run(statement.sql, statement.params)
    return true
  })
}

export async function importDbSnippetFolders(folders) {
  const list = Array.isArray(folders) ? folders.map((item) => String(item || '').trim()).filter(Boolean) : []
  if (!list.length) return 0
  return enqueue(async () => {
    const db = await getStorage()
    const now = Date.now()
    await db.transaction(
      list.map((folder, index) =>
        insertStatement(
          'db_sql_folders',
          { id: folder, name: folder, created_at: now + index, updated_at: now + index },
          FOLDER_COLUMNS,
          { mode: 'ignore' }
        )
      )
    )
    return list.length
  })
}

function memoryRow(scope, workspace, entry) {
  return {
    scope: String(scope),
    workspace: String(workspace || ''),
    id: String(entry.id || ''),
    title: String(entry.title || entry.content || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120),
    category: String(entry.category || ''),
    content: String(entry.content || ''),
    created_at: Number(entry.createdAt) || 0,
    updated_at: Number(entry.updatedAt) || Number(entry.createdAt) || 0
  }
}

function memoryItem(row) {
  return {
    id: row.id,
    scope: row.scope,
    workspace: row.workspace,
    title: row.title,
    category: row.category,
    content: row.content,
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0
  }
}

export async function replaceMemoryEntries(scope, workspace, entries) {
  if (scope !== 'global' && scope !== 'project') return false
  const key = scope === 'project' ? String(workspace || '') : ''
  const list = Array.isArray(entries) ? entries.filter((entry) => entry && entry.id) : []
  return enqueue(async () => {
    const db = await getStorage()
    const statements = [
      {
        type: 'run',
        sql: 'DELETE FROM memory_entries WHERE scope = ? AND workspace = ?',
        params: [scope, key]
      },
      ...list.map((entry) => insertStatement('memory_entries', memoryRow(scope, key, entry), MEMORY_COLUMNS))
    ]
    await db.transaction(statements)
    return list.length
  })
}

export async function listMemoryEntries({ scope, workspace, limit, offset } = {}) {
  const db = await getStorage()
  const { size, start } = resolvePage(limit, offset, 50, MAX_PAGE_SIZE)
  const filters: any[] = []
  const params: any[] = []
  if (scope === 'global' || scope === 'project') {
    filters.push('scope = ?')
    params.push(scope)
  }
  if (scope === 'project') {
    filters.push('workspace = ?')
    params.push(String(workspace || ''))
  }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : ''
  return queryPage(db, {
    table: 'memory_entries',
    where,
    params,
    orderBy: 'updated_at DESC, id DESC',
    size,
    start,
    mapRow: memoryItem
  })
}
