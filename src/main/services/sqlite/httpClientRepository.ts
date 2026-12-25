import { randomUUID } from 'node:crypto'
import { normalizeHttpClientState } from '../../../shared/httpCollections'
import { HTTP_HISTORY_LIMIT, httpHistoryEntryKey, normalizeHttpHistoryEntry } from '../../../shared/httpClient'
import { decrypt, encrypt, isCryptoReady, isEncrypted } from '../../utils/crypto'
import { getStorage } from './index'
import { createWriteQueue, insertStatement, parseJsonObject } from './repositoryKit'
import { TABLE_COLUMNS } from './tableCatalog'

const enqueue = createWriteQueue()
const COLLECTION_COLUMNS = TABLE_COLUMNS.http_collections
const REQUEST_COLUMNS = TABLE_COLUMNS.http_requests
const ENVIRONMENT_COLUMNS = TABLE_COLUMNS.http_environments
const HISTORY_COLUMNS = TABLE_COLUMNS.http_history

// 环境变量常放令牌与账号口令；落库前用本机密钥加密，旧明文数据读取时原样返回
function transformVariables(variables, transform) {
  const source = variables && typeof variables === 'object' && !Array.isArray(variables) ? variables : {}
  const result: any = {}
  for (const [key, value] of Object.entries(source)) {
    result[key] = typeof value === 'string' && value ? transform(value) : value
  }
  return result
}

function encryptVariables(variables) {
  if (!isCryptoReady()) return variables
  return transformVariables(variables, (value) => (isEncrypted(value) ? value : encrypt(value)))
}

function decryptVariables(variables) {
  return transformVariables(variables, (value) => {
    if (!isEncrypted(value)) return value
    return isCryptoReady() ? decrypt(value) : ''
  })
}

function environmentRow(environment, activeId, index, now) {
  return {
    id: environment.id,
    name: environment.name,
    variables: JSON.stringify(encryptVariables(environment.variables || {})),
    is_active: environment.id === activeId ? 1 : 0,
    created_at: now + index,
    updated_at: now
  }
}

function requestRow(request, collectionId, index, now) {
  return {
    id: request.id,
    collection_id: collectionId,
    name: request.name,
    method: request.method,
    url: request.url,
    headers: request.headersText || '',
    body: request.body || '',
    timeout_seconds: Number(request.timeoutSeconds) || 30,
    created_at: now + index,
    updated_at: now
  }
}

function requestFromRow(row) {
  return {
    id: row.id,
    name: row.name || '',
    method: row.method || 'GET',
    url: row.url || '',
    headersText: row.headers || '',
    body: row.body || '',
    timeoutSeconds: Number(row.timeout_seconds) || 30
  }
}

export async function loadHttpClientState() {
  const db = await getStorage()
  const [collections, requests, environments] = await Promise.all([
    db.all('SELECT * FROM http_collections ORDER BY created_at ASC, id ASC'),
    db.all('SELECT * FROM http_requests ORDER BY created_at ASC, id ASC'),
    db.all('SELECT * FROM http_environments ORDER BY created_at ASC, id ASC')
  ])
  const requestsByCollection = new Map<any, any>()
  for (const row of requests || []) {
    const list = requestsByCollection.get(row.collection_id) || []
    list.push(requestFromRow(row))
    requestsByCollection.set(row.collection_id, list)
  }
  const active = (environments || []).find((row) => Number(row.is_active) === 1)
  return normalizeHttpClientState({
    collections: (collections || []).map((row) => ({
      id: row.id,
      name: row.name,
      requests: requestsByCollection.get(row.id) || []
    })),
    environments: (environments || []).map((row) => ({
      id: row.id,
      name: row.name,
      variables: decryptVariables(parseJsonObject(row.variables))
    })),
    activeEnvironmentId: active?.id || ''
  })
}

export async function saveHttpClientState(rawState) {
  const state = normalizeHttpClientState(rawState)
  const now = Date.now()
  return enqueue(async () => {
    const db = await getStorage()
    const statements = [
      { type: 'run', sql: 'DELETE FROM http_requests', params: [] },
      { type: 'run', sql: 'DELETE FROM http_collections', params: [] },
      { type: 'run', sql: 'DELETE FROM http_environments', params: [] }
    ]
    state.environments.forEach((environment, index) => {
      const row = environmentRow(environment, state.activeEnvironmentId, index, now)
      statements.push(insertStatement('http_environments', row, ENVIRONMENT_COLUMNS))
    })
    let requestIndex = 0
    let collectionIndex = 0
    for (const collection of state.collections) {
      statements.push(
        insertStatement(
          'http_collections',
          {
            id: collection.id,
            name: collection.name,
            created_at: now + collectionIndex,
            updated_at: now
          },
          COLLECTION_COLUMNS
        )
      )
      collectionIndex += 1
      for (const request of collection.requests) {
        statements.push(
          insertStatement('http_requests', requestRow(request, collection.id, requestIndex, now), REQUEST_COLUMNS)
        )
        requestIndex += 1
      }
    }
    await db.transaction(statements)
    return true
  })
}

function normalizeHistory(raw) {
  const seen = new Set<any>()
  const result: any[] = []
  for (const entry of Array.isArray(raw) ? raw : []) {
    const normalized = normalizeHttpHistoryEntry(entry)
    if (!normalized) continue
    const key = httpHistoryEntryKey(normalized)
    if (seen.has(key)) continue
    seen.add(key)
    result.push(normalized)
    if (result.length >= HTTP_HISTORY_LIMIT) break
  }
  return result
}

export async function loadHttpHistory() {
  const db = await getStorage()
  const rows = await db.all('SELECT * FROM http_history ORDER BY created_at DESC, id DESC LIMIT ?', [
    HTTP_HISTORY_LIMIT
  ])
  return (rows || []).map((row) => ({
    method: row.method,
    url: row.url,
    headersText: row.headers || '',
    body: row.body || '',
    timeoutSeconds: Number(row.timeout_seconds) || 30
  }))
}

export async function saveHttpHistory(rawHistory) {
  const list = normalizeHistory(rawHistory)
  const now = Date.now()
  return enqueue(async () => {
    const db = await getStorage()
    const statements = [{ type: 'run', sql: 'DELETE FROM http_history', params: [] }]
    list.forEach((entry, index) => {
      const row: any = {
        id: randomUUID(),
        method: entry.method,
        url: entry.url,
        headers: entry.headersText || '',
        body: entry.body || '',
        timeout_seconds: Number(entry.timeoutSeconds) || 30,
        created_at: now - index,
        updated_at: now
      }
      statements.push(insertStatement('http_history', row, HISTORY_COLUMNS))
    })
    await db.transaction(statements)
    return true
  })
}
