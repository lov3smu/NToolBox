import { DATABASE_ENGINES } from './databaseEngines.js'
import { HTTP_METHODS } from './httpClient.js'

export const TOOL_GUIDE_PAGES = Object.freeze({
  database: '/database',
  http: '/http-client',
  redis: '/redis'
})

export const TOOL_DRAFT_PARAM = 'draft'
export const TOOL_DRAFT_MAX_LENGTH = 4000

const MAX_TEXT = 2000
const MAX_SHORT = 200

function text(value, limit = MAX_SHORT) {
  if (typeof value !== 'string' && typeof value !== 'number') return ''
  return String(value).trim().slice(0, limit)
}

function port(value, fallback) {
  const num = Math.trunc(Number(value))
  if (!Number.isFinite(num) || num < 1 || num > 65535) return fallback
  return num
}

function sanitizeSsh(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const ssh: any = {}
  if (typeof raw.enabled === 'boolean') ssh.enabled = raw.enabled
  const host = text(raw.host)
  if (host) ssh.host = host
  const sshPort = port(raw.port, 0)
  if (sshPort) ssh.port = sshPort
  const user = text(raw.user)
  if (user) ssh.user = user
  const keyPath = text(raw.keyPath, 500)
  if (keyPath) ssh.keyPath = keyPath
  return Object.keys(ssh).length ? ssh : null
}

function sanitizeDatabaseDraft(raw) {
  const draft: any = {}
  const engine = text(raw.engine, 20)
  if (DATABASE_ENGINES.includes(engine)) draft.engine = engine
  for (const key of ['name', 'group', 'user', 'database', 'schema', 'filePath', 'jdbcUrl']) {
    const value = text(raw[key], MAX_SHORT)
    if (value) draft[key] = value
  }
  const host = text(raw.host)
  if (host) draft.host = host
  const dbPort = port(raw.port, 0)
  if (dbPort) draft.port = dbPort
  if (typeof raw.readOnly === 'boolean') draft.readOnly = raw.readOnly
  if (typeof raw.savePassword === 'boolean') draft.savePassword = raw.savePassword
  const ssh = sanitizeSsh(raw.ssh)
  if (ssh) draft.ssh = ssh
  // 凭据永远不进入深链草稿
  delete draft.password
  return draft
}

function sanitizeHttpDraft(raw) {
  const draft: any = {}
  const method = text(raw.method, 10).toUpperCase()
  if (HTTP_METHODS.includes(method)) draft.method = method
  const url = text(raw.url, MAX_TEXT)
  if (url) draft.url = url
  const headersText = typeof raw.headersText === 'string' ? raw.headersText.slice(0, 4000) : ''
  if (headersText) draft.headersText = headersText
  const body = typeof raw.body === 'string' ? raw.body.slice(0, 20000) : ''
  if (body) draft.body = body
  const name = text(raw.name, 120)
  if (name) draft.name = name
  return draft
}

function sanitizeRedisDraft(raw) {
  const draft: any = {}
  for (const key of ['name', 'group', 'username']) {
    const value = text(raw[key], MAX_SHORT)
    if (value) draft[key] = value
  }
  const host = text(raw.host)
  if (host) draft.host = host
  const redisPort = port(raw.port, 0)
  if (redisPort) draft.port = redisPort
  const db = Math.trunc(Number(raw.db))
  if (Number.isFinite(db) && db >= 0 && db <= 255) draft.db = db
  if (typeof raw.readOnly === 'boolean') draft.readOnly = raw.readOnly
  if (raw.tls && typeof raw.tls === 'object' && !Array.isArray(raw.tls)) {
    const tls: any = {}
    if (typeof raw.tls.enabled === 'boolean') tls.enabled = raw.tls.enabled
    if (typeof raw.tls.verify === 'boolean') tls.verify = raw.tls.verify
    if (Object.keys(tls).length) draft.tls = tls
  }
  const ssh = sanitizeSsh(raw.ssh)
  if (ssh) draft.ssh = ssh
  delete draft.password
  return draft
}

const SANITIZERS = {
  database: sanitizeDatabaseDraft,
  http: sanitizeHttpDraft,
  redis: sanitizeRedisDraft
}

export function sanitizeToolDraft(page, raw) {
  const sanitize = SANITIZERS[page]
  if (!sanitize || !raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const draft = sanitize(raw)
  return Object.keys(draft).length ? draft : null
}

export function buildToolPageLink(page, draft = {}) {
  const basePath = TOOL_GUIDE_PAGES[page]
  if (!basePath) return ''
  const sanitized = sanitizeToolDraft(page, draft)
  if (!sanitized) return basePath
  const encoded = encodeURIComponent(JSON.stringify(sanitized))
  if (encoded.length > TOOL_DRAFT_MAX_LENGTH) return basePath
  return `${basePath}?${TOOL_DRAFT_PARAM}=${encoded}`
}

export function parseToolPageDraft(page, raw) {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > TOOL_DRAFT_MAX_LENGTH) return null
  try {
    return sanitizeToolDraft(page, JSON.parse(raw))
  } catch {
    return null
  }
}

export function buildToolGuide(page, draft = {}, label = '') {
  const path = buildToolPageLink(page, draft)
  if (!path) return null
  return {
    page,
    path,
    label:
      text(label, 120) ||
      (page === 'database' ? '打开数据库连接配置' : page === 'http' ? '打开 HTTP 客户端' : '打开 Redis 连接配置')
  }
}

export function normalizeToolGuide(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const page = Object.prototype.hasOwnProperty.call(TOOL_GUIDE_PAGES, raw.page) ? raw.page : ''
  const path = text(raw.path, 4200)
  if (!path || !path.startsWith('/') || path.startsWith('//')) return null
  return {
    page,
    path,
    label: text(raw.label, 120) || '打开工具页配置'
  }
}
