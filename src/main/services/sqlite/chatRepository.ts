import { getStorage } from './index'
import {
  clampLimit,
  countRows,
  createWriteQueue,
  escapeLike,
  getAppStateValue,
  insertStatement,
  parseJsonObject,
  queryPage,
  resolvePage,
  setAppStateValue
} from './repositoryKit'
import { cascadeDeleteStatements, TABLE_COLUMNS } from './tableCatalog'

const MESSAGE_PAGE_SIZE = 60
const SUMMARY_PAGE_SIZE = 60
const MAX_MESSAGE_PAGE = 200
const MAX_SUMMARY_PAGE = 200
const FTS_INDEX_FLAG = 'chat_fts_ready'
const FTS_BATCH_SIZE = 500
const SESSION_COLUMNS = TABLE_COLUMNS.chat_sessions
const MESSAGE_COLUMNS = TABLE_COLUMNS.chat_messages
const FTS_COLUMNS = TABLE_COLUMNS.chat_messages_fts

const enqueue = createWriteQueue()
let ftsReady = false

function toSessionRow(session) {
  const now = Date.now()
  const meta: any = {}
  if (session.usage && typeof session.usage === 'object') meta.usage = session.usage
  if (session.contextUsage && typeof session.contextUsage === 'object') meta.contextUsage = session.contextUsage
  if (session.context && typeof session.context === 'object') meta.context = session.context
  if (Array.isArray(session.toolAllowlist)) meta.toolAllowlist = session.toolAllowlist
  if (session.task && typeof session.task === 'object' && !Array.isArray(session.task)) meta.task = session.task
  return {
    id: String(session.id || ''),
    title: typeof session.title === 'string' ? session.title : '',
    workspace: typeof session.workspace === 'string' ? session.workspace : '',
    provider: typeof session.provider === 'string' ? session.provider : '',
    model: typeof session.model === 'string' ? session.model : '',
    pinned: session.pinned === true ? 1 : 0,
    archived: session.archived === true ? 1 : 0,
    unread: session.unread === true ? 1 : 0,
    forked_from: typeof session.forkedFrom === 'string' ? session.forkedFrom : '',
    created_at: Number(session.createdAt) || now,
    updated_at: Number(session.updatedAt) || now,
    meta_json: JSON.stringify(meta)
  }
}

function fromSessionRow(row) {
  const meta = parseJsonObject(row.meta_json)
  const session: any = {
    id: row.id,
    title: row.title,
    messages: [],
    workspace: row.workspace || '',
    provider: row.provider || '',
    model: row.model || '',
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0
  }
  if (row.pinned) session.pinned = true
  if (row.archived) session.archived = true
  if (row.unread) session.unread = true
  if (row.forked_from) session.forkedFrom = row.forked_from
  if (meta.usage) session.usage = meta.usage
  if (meta.contextUsage) session.contextUsage = meta.contextUsage
  if (meta.context) session.context = meta.context
  if (Array.isArray(meta.toolAllowlist)) session.toolAllowlist = meta.toolAllowlist
  if (meta.task && typeof meta.task === 'object' && !Array.isArray(meta.task)) session.task = meta.task
  return session
}

function extractMessageText(message) {
  if (!message || typeof message !== 'object') return ''
  const parts: any[] = []
  const push = (value) => {
    if (typeof value === 'string' && value.trim()) parts.push(value.trim())
  }
  push(message.content)
  if (Array.isArray(message.content)) {
    for (const part of message.content) {
      if (typeof part === 'string') push(part)
      else if (part && typeof part === 'object') push(part.text || part.content)
    }
  }
  return parts.join('\n').trim()
}

function messageInsertStatements(session, messages, startIndex) {
  const statements: any[] = []
  const fallbackTime = Number(session.updatedAt) || Date.now()
  messages.forEach((message, index) => {
    if (index < startIndex || !message || typeof message !== 'object') return
    const messageId = `${session.id}:${index}`
    statements.push(
      insertStatement(
        'chat_messages',
        {
          id: messageId,
          session_id: session.id,
          seq: index,
          payload: JSON.stringify(message),
          created_at: Number(message.createdAt) || fallbackTime,
          updated_at: Number(message.updatedAt) || Number(message.createdAt) || fallbackTime
        },
        MESSAGE_COLUMNS
      )
    )
    const text = extractMessageText(message)
    if (text) {
      statements.push(
        insertStatement('chat_messages_fts', { content: text, session_id: session.id, msg_id: messageId }, FTS_COLUMNS)
      )
    }
  })
  return statements
}

function messageStatements(session) {
  const statements = [
    { type: 'run', sql: 'DELETE FROM chat_messages WHERE session_id = ?', params: [session.id] },
    { type: 'run', sql: 'DELETE FROM chat_messages_fts WHERE session_id = ?', params: [session.id] }
  ]
  const messages = Array.isArray(session.messages) ? session.messages : []
  statements.push(...messageInsertStatements(session, messages, 0))
  return statements
}

function messageDiffStatements(session, existingRows) {
  const messages = Array.isArray(session.messages) ? session.messages : []
  const existing = Array.isArray(existingRows) ? existingRows : []
  const payloads = messages.map((message) =>
    message && typeof message === 'object' ? JSON.stringify(message) : '\u0000invalid'
  )
  const limit = Math.min(existing.length, messages.length)
  let firstDiff = 0
  while (firstDiff < limit && existing[firstDiff].payload === payloads[firstDiff]) firstDiff += 1
  if (firstDiff === existing.length && firstDiff === messages.length) return []

  const statements: any[] = []
  if (firstDiff < existing.length) {
    statements.push({
      type: 'run',
      sql: 'DELETE FROM chat_messages WHERE session_id = ? AND seq >= ?',
      params: [session.id, firstDiff]
    })
    const removed = existing
      .slice(firstDiff)
      .map((row) => String(row.id || ''))
      .filter(Boolean)
    if (removed.length) {
      statements.push({
        type: 'run',
        sql: `DELETE FROM chat_messages_fts WHERE msg_id IN (${removed.map(() => '?').join(', ')})`,
        params: removed
      })
    }
  }
  statements.push(...messageInsertStatements(session, messages, firstDiff))
  return statements
}

function upsertSessionStatement(row) {
  return insertStatement('chat_sessions', row, SESSION_COLUMNS, { conflict: 'id' })
}

export async function loadChatSessions() {
  const db = await getStorage()
  const [sessionRows, messageRows] = await Promise.all([
    db.all('SELECT * FROM chat_sessions ORDER BY updated_at DESC, created_at DESC'),
    db.all('SELECT session_id, payload FROM chat_messages ORDER BY session_id ASC, seq ASC')
  ])
  const messagesBySession = new Map<any, any>()
  for (const row of messageRows) {
    let message
    try {
      message = JSON.parse(row.payload)
    } catch {
      continue
    }
    if (!message || typeof message !== 'object') continue
    const list = messagesBySession.get(row.session_id)
    if (list) list.push(message)
    else messagesBySession.set(row.session_id, [message])
  }
  return sessionRows.map((row) => {
    const session = fromSessionRow(row)
    session.messages = messagesBySession.get(row.id) || []
    return session
  })
}

export async function loadChatSessionMetaRows() {
  const db = await getStorage()
  const rows = await db.all('SELECT * FROM chat_sessions ORDER BY updated_at DESC, created_at DESC')
  return rows.map((row) => fromSessionRow(row))
}

export async function loadChatSessionSummaries({ limit, offset, keyword, includeArchived = true }: any = {}) {
  const db = await getStorage()
  const { size, start } = resolvePage(limit, offset, SUMMARY_PAGE_SIZE, MAX_SUMMARY_PAGE)
  const search = String(keyword || '')
    .trim()
    .toLowerCase()
  const filters: any[] = []
  const params: any[] = []
  if (!includeArchived) filters.push('archived = 0')
  if (search) {
    filters.push('(lower(title) LIKE ? OR lower(workspace) LIKE ?)')
    params.push(`%${search}%`, `%${search}%`)
  }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : ''
  return queryPage(db, {
    table: 'chat_sessions',
    where,
    params,
    orderBy: 'updated_at DESC, created_at DESC',
    size,
    start,
    mapRow: (row) => {
      const session = fromSessionRow(row)
      delete session.messages
      return session
    }
  })
}

export async function saveChatSession(rawSession) {
  if (!rawSession || typeof rawSession !== 'object') return false
  const session = JSON.parse(JSON.stringify(rawSession))
  if (!session.id) return false
  const row = toSessionRow(session)
  return enqueue(async () => {
    const db = await getStorage()
    if (!Array.isArray(session.messages)) {
      await db.transaction([upsertSessionStatement(row)])
      return true
    }
    const existing = await db.all('SELECT id, payload FROM chat_messages WHERE session_id = ? ORDER BY seq ASC', [
      session.id
    ])
    await db.transaction([upsertSessionStatement(row), ...messageDiffStatements(session, existing)])
    return true
  })
}

export async function importChatSessions(list) {
  if (!Array.isArray(list) || list.length === 0) return 0
  const sessions = list
    .filter((item) => item && typeof item === 'object' && item.id)
    .map((item) => JSON.parse(JSON.stringify(item)))
  if (!sessions.length) return 0
  return enqueue(async () => {
    const db = await getStorage()
    const statements: any[] = []
    for (const session of sessions) {
      statements.push(upsertSessionStatement(toSessionRow(session)))
      statements.push(...messageStatements(session))
    }
    await db.transaction(statements)
    return sessions.length
  })
}

export async function deleteChatSession(id) {
  const sessionId = String(id || '')
  if (!sessionId) return false
  return enqueue(async () => {
    const db = await getStorage()
    await db.transaction(cascadeDeleteStatements('chat_sessions', sessionId))
    return true
  })
}

export async function pruneChatSessions(cutoff) {
  const threshold = Number(cutoff)
  if (!Number.isFinite(threshold)) return 0
  return enqueue(async () => {
    const db = await getStorage()
    const rows = await db.all('SELECT id FROM chat_sessions WHERE pinned = 0 AND updated_at < ?', [threshold])
    if (!rows.length) return 0
    await db.transaction(rows.flatMap((row) => cascadeDeleteStatements('chat_sessions', row.id)))
    return rows.length
  })
}

export async function clearChatSessionMessages(id) {
  const sessionId = String(id || '')
  if (!sessionId) return false
  return enqueue(async () => {
    const db = await getStorage()
    await db.transaction([
      { type: 'run', sql: 'DELETE FROM chat_messages WHERE session_id = ?', params: [sessionId] },
      { type: 'run', sql: 'DELETE FROM chat_messages_fts WHERE session_id = ?', params: [sessionId] },
      { type: 'run', sql: 'UPDATE chat_sessions SET updated_at = ? WHERE id = ?', params: [Date.now(), sessionId] }
    ])
    return true
  })
}

export async function loadChatMessagePage({ sessionId, limit, beforeSeq }: any = {}) {
  const id = String(sessionId || '')
  if (!id) return { items: [], total: 0, hasMore: false, nextBeforeSeq: null }
  const db = await getStorage()
  const size = clampLimit(limit, MESSAGE_PAGE_SIZE, MAX_MESSAGE_PAGE)
  const before = Number(beforeSeq)
  const hasCursor = Number.isFinite(before)
  const total = await countRows(db, 'chat_messages', 'WHERE session_id = ?', [id])
  const rows = hasCursor
    ? await db.all(
        'SELECT seq, payload FROM chat_messages WHERE session_id = ? AND seq < ? ORDER BY seq DESC LIMIT ?',
        [id, before, size]
      )
    : await db.all('SELECT seq, payload FROM chat_messages WHERE session_id = ? ORDER BY seq DESC LIMIT ?', [id, size])
  const items: any[] = []
  for (const row of [...rows].reverse()) {
    try {
      const message = JSON.parse(row.payload)
      if (message && typeof message === 'object') items.push({ seq: row.seq, message })
    } catch {
      // 跳过损坏的消息行
    }
  }
  const oldest = rows.length ? rows[rows.length - 1].seq : null
  return {
    items,
    total,
    hasMore: rows.length === size && oldest !== null && oldest > 0,
    nextBeforeSeq: oldest
  }
}

export async function ensureChatSearchIndex() {
  if (ftsReady) return true
  return enqueue(async () => {
    if (ftsReady) return true
    const db = await getStorage()
    if ((await getAppStateValue(db, FTS_INDEX_FLAG)) === '1') {
      ftsReady = true
      return true
    }
    await db.run('DELETE FROM chat_messages_fts')
    const rows = await db.all('SELECT id, session_id, payload FROM chat_messages ORDER BY session_id ASC, seq ASC')
    let batch: any[] = []
    for (const row of rows) {
      let message
      try {
        message = JSON.parse(row.payload)
      } catch {
        continue
      }
      const text = extractMessageText(message)
      if (!text) continue
      batch.push(
        insertStatement('chat_messages_fts', { content: text, session_id: row.session_id, msg_id: row.id }, FTS_COLUMNS)
      )
      if (batch.length >= FTS_BATCH_SIZE) {
        await db.transaction(batch)
        batch = []
      }
    }
    if (batch.length) await db.transaction(batch)
    await setAppStateValue(db, FTS_INDEX_FLAG, '1')
    ftsReady = true
    return true
  })
}

function buildSnippet(text, keyword) {
  const index = text.toLowerCase().indexOf(keyword.toLowerCase())
  if (index < 0) return text.slice(0, 60)
  const start = Math.max(0, index - 30)
  const end = Math.min(text.length, index + keyword.length + 30)
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`
}

export async function searchChatMessages({ keyword, limit }: any = {}) {
  const search = String(keyword || '').trim()
  if (!search) return { success: true, items: [], total: 0 }
  const max = Math.min(50, Math.max(1, Math.floor(Number(limit)) || 20))
  await ensureChatSearchIndex()
  const db = await getStorage()
  const items: any[] = []
  const seen = new Set<any>()
  const addItem = (item) => {
    if (items.length >= max || seen.has(item.sessionId)) return
    seen.add(item.sessionId)
    items.push(item)
  }

  if (search.length >= 3) {
    try {
      const rows = await db.all(
        `SELECT f.session_id AS sessionId, s.title, s.workspace, s.updated_at AS updatedAt,
                snippet(chat_messages_fts, 0, '', '', '…', 16) AS snippet
         FROM chat_messages_fts f
         JOIN chat_sessions s ON s.id = f.session_id
         WHERE f MATCH ?
         ORDER BY rank
         LIMIT ?`,
        [`"${search.replace(/"/g, '""')}"`, max * 4]
      )
      for (const row of rows) {
        addItem({
          sessionId: row.sessionId,
          title: row.title || '',
          workspace: row.workspace || '',
          updatedAt: Number(row.updatedAt) || 0,
          snippet: String(row.snippet || '')
        })
      }
    } catch {
      // FTS 不可用时退回 LIKE 扫描
    }
  }

  if (items.length < max) {
    const rows = await db.all(
      `SELECT m.session_id AS sessionId, m.payload, s.title, s.workspace, s.updated_at AS updatedAt
       FROM chat_messages m
       JOIN chat_sessions s ON s.id = m.session_id
       WHERE m.payload LIKE ? ESCAPE '\\'
       ORDER BY s.updated_at DESC, m.seq DESC
       LIMIT ?`,
      [`%${escapeLike(search)}%`, max * 6]
    )
    const needle = search.toLowerCase()
    for (const row of rows) {
      if (seen.has(row.sessionId)) continue
      let message
      try {
        message = JSON.parse(row.payload)
      } catch {
        continue
      }
      const text = extractMessageText(message)
      if (!text || !text.toLowerCase().includes(needle)) continue
      addItem({
        sessionId: row.sessionId,
        title: row.title || '',
        workspace: row.workspace || '',
        updatedAt: Number(row.updatedAt) || 0,
        snippet: buildSnippet(text, search)
      })
    }
  }
  return { success: true, items, total: items.length }
}

export async function countChatSessions() {
  const db = await getStorage()
  return countRows(db, 'chat_sessions')
}
