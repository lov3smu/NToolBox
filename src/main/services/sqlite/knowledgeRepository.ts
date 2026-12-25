import crypto from 'node:crypto'
import { getStorage } from './index'
import {
  appStateStatement,
  createWriteQueue,
  escapeLike,
  getAppStateValue,
  insertStatement,
  parseJsonObject
} from './repositoryKit'
import { TABLE_COLUMNS, truncateTableStatements } from './tableCatalog'

const INDEX_STATE_KEY = 'knowledge_fts_state_v1'
const MAX_CANDIDATES = 600
const MAX_TOKEN_FILTERS = 8
const MAX_FTS_TOKENS = 8
const FILE_COLUMNS = TABLE_COLUMNS.knowledge_files
const FILE_UPDATE_COLUMNS = FILE_COLUMNS.filter((column) => column !== 'id' && column !== 'created_at')

const enqueue = createWriteQueue()

function rowToFile(row) {
  return {
    id: row.id,
    path: row.path || '',
    sourceId: row.source_id || '',
    sourceLabel: row.source_label || '',
    label: row.label || '',
    content: row.content || '',
    size: Number(row.size) || 0,
    modifiedAt: Number(row.modified_at) || 0
  }
}

export function knowledgeFileId(pathKey) {
  return crypto
    .createHash('sha1')
    .update(String(pathKey || ''))
    .digest('hex')
}

export async function getKnowledgeIndexState() {
  const db = await getStorage()
  const value = await getAppStateValue(db, INDEX_STATE_KEY)
  if (!value) return null
  return parseJsonObject(value, null)
}

export async function replaceKnowledgeIndex(files, state) {
  const records = Array.isArray(files) ? files : []
  const now = Date.now()
  return enqueue(async () => {
    const db = await getStorage()
    const statements = truncateTableStatements('knowledge_files')
    for (const file of records) {
      statements.push(
        insertStatement(
          'knowledge_files',
          {
            id: file.id,
            path: file.path,
            source_id: file.sourceId || '',
            source_label: file.sourceLabel || '',
            label: file.label || '',
            content: file.content || '',
            size: Number(file.size) || 0,
            modified_at: Number(file.modifiedAt) || 0,
            created_at: now,
            updated_at: now
          },
          FILE_COLUMNS
        )
      )
      statements.push({
        type: 'run',
        sql: 'INSERT INTO knowledge_files_fts (content, file_id) VALUES (?, ?)',
        params: [file.content || '', file.id]
      })
    }
    statements.push(appStateStatement(INDEX_STATE_KEY, JSON.stringify(state || {}), now))
    await db.transaction(statements)
  })
}

export async function clearKnowledgeIndex() {
  return enqueue(async () => {
    const db = await getStorage()
    await db.transaction([
      ...truncateTableStatements('knowledge_files'),
      { type: 'run', sql: 'DELETE FROM app_state WHERE key = ?', params: [INDEX_STATE_KEY] }
    ])
  })
}

// 增量索引只写入变更/新增文件并删除移除文件，避免任何文件变化都全量重建。
export async function syncKnowledgeIndex({ upserts = [], removals = [], state }: any = {}) {
  const records = Array.isArray(upserts) ? upserts : []
  const removedIds = Array.isArray(removals) ? removals : []
  const now = Date.now()
  return enqueue(async () => {
    const db = await getStorage()
    const statements: any[] = []
    for (const id of removedIds) {
      statements.push({ type: 'run', sql: 'DELETE FROM knowledge_files_fts WHERE file_id = ?', params: [id] })
      statements.push({ type: 'run', sql: 'DELETE FROM knowledge_files WHERE id = ?', params: [id] })
    }
    for (const file of records) {
      statements.push(
        insertStatement(
          'knowledge_files',
          {
            id: file.id,
            path: file.path,
            source_id: file.sourceId || '',
            source_label: file.sourceLabel || '',
            label: file.label || '',
            content: file.content || '',
            size: Number(file.size) || 0,
            modified_at: Number(file.modifiedAt) || 0,
            created_at: now,
            updated_at: now
          },
          FILE_COLUMNS,
          { conflict: 'id', update: FILE_UPDATE_COLUMNS }
        )
      )
      statements.push({ type: 'run', sql: 'DELETE FROM knowledge_files_fts WHERE file_id = ?', params: [file.id] })
      statements.push({
        type: 'run',
        sql: 'INSERT INTO knowledge_files_fts (content, file_id) VALUES (?, ?)',
        params: [file.content || '', file.id]
      })
    }
    statements.push(appStateStatement(INDEX_STATE_KEY, JSON.stringify(state || {}), now))
    await db.transaction(statements)
  })
}

export async function findKnowledgeCandidates(tokens: any[] = []) {
  const db = await getStorage()
  const normalized = tokens.map((token) => String(token || '').trim()).filter(Boolean)
  const seen = new Set<any>()
  const results: any[] = []
  const addRows = (rows) => {
    for (const row of rows || []) {
      if (results.length >= MAX_CANDIDATES) return
      const file = rowToFile(row)
      if (!file.id || seen.has(file.id)) continue
      seen.add(file.id)
      results.push(file)
    }
  }

  const ftsEligible =
    normalized.length > 0 && normalized.length <= MAX_FTS_TOKENS && normalized.every((token) => [...token].length >= 3)
  if (ftsEligible) {
    try {
      const match = normalized.map((token) => `"${token.replace(/"/g, '""')}"`).join(' OR ')
      const rows = await db.all(
        `SELECT k.* FROM knowledge_files_fts f
         JOIN knowledge_files k ON k.id = f.file_id
         WHERE knowledge_files_fts MATCH ?
         ORDER BY rank
         LIMIT ?`,
        [match, MAX_CANDIDATES]
      )
      addRows(rows)
      if (results.length) return results
    } catch {
      // FTS 不可用时由 LIKE 查询兜底
    }
  }

  const likeTokens = normalized.slice(0, MAX_TOKEN_FILTERS)
  if (likeTokens.length) {
    const clauses: any[] = []
    const params: any[] = []
    for (const token of likeTokens) {
      const pattern = `%${escapeLike(token)}%`
      clauses.push(`(content LIKE ? ESCAPE '\\' OR label LIKE ? ESCAPE '\\')`)
      params.push(pattern, pattern)
    }
    const rows = await db.all(`SELECT * FROM knowledge_files WHERE ${clauses.join(' OR ')} LIMIT ?`, [
      ...params,
      MAX_CANDIDATES
    ])
    addRows(rows)
  }

  return results
}

export async function listKnowledgeFiles(limit = MAX_CANDIDATES) {
  const db = await getStorage()
  const safeLimit = Math.min(MAX_CANDIDATES, Math.max(1, Math.floor(Number(limit) || MAX_CANDIDATES)))
  const rows = await db.all('SELECT * FROM knowledge_files ORDER BY path ASC LIMIT ?', [safeLimit])
  return (rows || []).map(rowToFile)
}
