import { firstNonEmptyLine, normalizeMultilineText } from './text.js'

// 运行产物（Output）：一次运行产生的用户可见结果，供搜索、回源与后续 Work 关联。
// 只保存本地数据；保留上限与内容长度在这里统一约束。
export type WorkOutput = {
  id: string
  source: string
  sourceId: string
  runId: string
  kind: string
  title: string
  content: string
  excerpt: string
  status: string
  workspace: string
  files: string[]
  createdAt: number
  updatedAt: number
}

export type NormalizedWorkOutput = WorkOutput

export const WORK_OUTPUT_LIMITS = Object.freeze({
  contentLength: 50000,
  excerptLength: 280,
  titleLength: 280,
  sourceIdLength: 200,
  runIdLength: 200,
  workspaceLength: 1000,
  fileCount: 50,
  listDefault: 20,
  listMax: 100,
  searchDefault: 20,
  searchMax: 50,
  searchQueryLength: 200,
  retentionDays: 30,
  retentionCount: 1000
})

export const WORK_OUTPUT_SOURCES = Object.freeze(['agent-task', 'chat-run', 'automation-run', 'team-share'])
export const WORK_OUTPUT_KINDS = Object.freeze(['text', 'file', 'mixed'])
export const WORK_OUTPUT_STATUSES = Object.freeze(['completed', 'failed', 'cancelled'])

export function isWorkOutputSource(value) {
  return WORK_OUTPUT_SOURCES.includes(value)
}

export function isWorkOutputKind(value) {
  return WORK_OUTPUT_KINDS.includes(value)
}

export function isWorkOutputStatus(value) {
  return WORK_OUTPUT_STATUSES.includes(value)
}

export function createWorkOutputId() {
  const random = Math.random().toString(36).slice(2, 8)
  return `out-${Date.now().toString(36)}-${random}`
}

function normalizeText(value) {
  return normalizeMultilineText(value, WORK_OUTPUT_LIMITS.contentLength)
}

function firstLineOf(text) {
  return firstNonEmptyLine(text)
}

export function buildWorkOutputExcerpt(text, max = WORK_OUTPUT_LIMITS.excerptLength) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

function normalizeFiles(raw) {
  const list = Array.isArray(raw) ? raw : []
  const files = []
  const seen = new Set()
  for (const entry of list) {
    const value = typeof entry === 'string' ? entry.trim() : String(entry?.path || '').trim()
    if (!value || seen.has(value)) continue
    seen.add(value)
    files.push(value)
    if (files.length >= WORK_OUTPUT_LIMITS.fileCount) break
  }
  return files
}

function normalizeKind(rawKind, content, files) {
  if (isWorkOutputKind(rawKind)) return rawKind
  if (files.length) return content ? 'mixed' : 'file'
  return 'text'
}

export function normalizeWorkOutput(raw): WorkOutput | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const source = String(raw.source || '').trim()
  if (!isWorkOutputSource(source)) return null
  const status = String(raw.status || '').trim()
  if (!isWorkOutputStatus(status)) return null

  const content = normalizeText(raw.content)
  const files = normalizeFiles(raw.files)
  const rawTitle = typeof raw.title === 'string' ? raw.title.trim() : ''
  if (!content.trim() && !files.length && !rawTitle) return null
  const title =
    (rawTitle || firstLineOf(content) || files[0] || '').slice(0, WORK_OUTPUT_LIMITS.titleLength) || '未命名产物'
  const excerpt =
    buildWorkOutputExcerpt(raw.excerpt) || buildWorkOutputExcerpt(content) || buildWorkOutputExcerpt(title)
  const now = Date.now()
  const createdAt = Number.isFinite(raw.createdAt) && raw.createdAt > 0 ? Math.floor(raw.createdAt) : now
  const updatedAt = Number.isFinite(raw.updatedAt) && raw.updatedAt > 0 ? Math.floor(raw.updatedAt) : createdAt

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 128) : createWorkOutputId(),
    source,
    sourceId: String(raw.sourceId || '')
      .trim()
      .slice(0, WORK_OUTPUT_LIMITS.sourceIdLength),
    runId: String(raw.runId || '')
      .trim()
      .slice(0, WORK_OUTPUT_LIMITS.runIdLength),
    kind: normalizeKind(raw.kind, content, files),
    title,
    content,
    excerpt,
    status,
    workspace: String(raw.workspace || '')
      .trim()
      .slice(0, WORK_OUTPUT_LIMITS.workspaceLength),
    files,
    createdAt,
    updatedAt
  }
}

export function normalizeWorkOutputSummary(raw) {
  const output = normalizeWorkOutput(raw)
  if (!output) return null
  const { content: _content, ...summary } = output
  return summary
}

export function normalizeWorkOutputSearch(raw = {}) {
  const source: any = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const keyword = String(source.keyword || source.query || '')
    .trim()
    .slice(0, WORK_OUTPUT_LIMITS.searchQueryLength)
  const limit = Math.min(
    WORK_OUTPUT_LIMITS.searchMax,
    Math.max(1, Math.floor(Number(source.limit)) || WORK_OUTPUT_LIMITS.searchDefault)
  )
  return { keyword, limit }
}
