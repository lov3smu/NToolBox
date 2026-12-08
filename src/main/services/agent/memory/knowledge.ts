import path from 'node:path'
import fs from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { log } from '../../../utils'
import { t } from '../../i18n'
import {
  findKnowledgeCandidates,
  getKnowledgeIndexState,
  knowledgeFileId,
  replaceKnowledgeIndex
} from '../../sqlite/knowledgeRepository'
import {
  IGNORED_DIRS,
  INDEXABLE_EXTENSIONS,
  INDEXABLE_NAMES,
  KNOWLEDGE_FILE,
  MAX_EXCERPT_LENGTH,
  MAX_KNOWLEDGE_DEPTH,
  MAX_KNOWLEDGE_FILES,
  MAX_KNOWLEDGE_FILE_BYTES,
  MAX_KNOWLEDGE_INDEX_BYTES,
  MAX_KNOWLEDGE_SOURCES
} from './constants'
import { normalizePathKey } from './paths'
import { readSources, readStore, writeStore } from './store'
import { countOccurrences, tokenize } from './text'

function isIndexableFile(filePath) {
  const name = path.basename(filePath)
  if (!name || name.startsWith('.')) return false
  const extension = path.extname(name).slice(1).toLowerCase()
  if (extension) return INDEXABLE_EXTENSIONS.has(extension)
  return INDEXABLE_NAMES.has(name.toLowerCase())
}

export async function addKnowledgeSource(input: any = {}) {
  const type = input.type
  if (type !== 'directory' && type !== 'file') {
    return { success: false, error: '知识来源类型必须是 directory 或 file' }
  }
  const raw = typeof input.targetPath === 'string' ? input.targetPath.trim() : ''
  if (!raw || raw.includes('\0')) return { success: false, error: '知识来源路径无效' }

  const target = path.resolve(raw)
  let stat
  try {
    stat = await fs.promises.stat(target)
  } catch {
    return { success: false, error: '知识来源路径不存在' }
  }
  if (type === 'directory' && !stat.isDirectory()) {
    return { success: false, error: '所选路径不是目录' }
  }
  if (type === 'file') {
    if (!stat.isFile()) return { success: false, error: '所选路径不是文件' }
    if (!isIndexableFile(target)) {
      return { success: false, error: '不支持该文件类型，请选择文本、代码、配置或文档文件' }
    }
    if (stat.size > MAX_KNOWLEDGE_FILE_BYTES) {
      return { success: false, error: '文件超过 512 KB，无法加入知识库' }
    }
  }

  const store = await readStore(KNOWLEDGE_FILE)
  const sources = readSources(store)
  const key = normalizePathKey(target)
  const existing = sources.find((source) => source.type === type && normalizePathKey(source.path) === key)
  if (existing) return { success: true, source: existing, duplicated: true }
  if (sources.length >= MAX_KNOWLEDGE_SOURCES) {
    return { success: false, error: `知识库来源已达上限（${MAX_KNOWLEDGE_SOURCES} 个）` }
  }

  const now = Date.now()
  const source = {
    id: randomUUID(),
    type,
    path: target,
    label: path.basename(target) || target,
    enabled: true,
    addedAt: now,
    updatedAt: now
  }
  sources.push(source)
  await writeStore(KNOWLEDGE_FILE, { version: 1, sources })
  return { success: true, source }
}

export async function removeKnowledgeSource(id) {
  if (typeof id !== 'string' || !id) return { success: false, error: '缺少知识来源 ID' }
  const store = await readStore(KNOWLEDGE_FILE)
  const sources = readSources(store)
  const next = sources.filter((source) => source.id !== id)
  if (next.length === sources.length) return { success: false, error: '知识来源不存在' }
  await writeStore(KNOWLEDGE_FILE, { version: 1, sources: next })
  return { success: true }
}

export async function setKnowledgeSourceEnabled(id, enabled) {
  if (typeof id !== 'string' || !id) return { success: false, error: '缺少知识来源 ID' }
  const store = await readStore(KNOWLEDGE_FILE)
  const sources = readSources(store)
  const source = sources.find((item) => item.id === id)
  if (!source) return { success: false, error: '知识来源不存在' }
  source.enabled = Boolean(enabled)
  source.updatedAt = Date.now()
  await writeStore(KNOWLEDGE_FILE, { version: 1, sources })
  return { success: true, source }
}

async function collectSourceFiles(source, files, state, depth = 0) {
  if (files.length >= MAX_KNOWLEDGE_FILES) {
    state.truncated = true
    return
  }
  let stat
  try {
    stat = await fs.promises.stat(source.path)
  } catch {
    state.missing += 1
    return
  }

  if (stat.isFile()) {
    if (stat.size <= MAX_KNOWLEDGE_FILE_BYTES && isIndexableFile(source.path)) {
      files.push({ filePath: source.path, source, size: stat.size, mtimeMs: stat.mtimeMs })
    } else {
      state.skipped += 1
    }
    return
  }
  if (!stat.isDirectory() || depth > MAX_KNOWLEDGE_DEPTH) return

  let entries
  try {
    entries = await fs.promises.readdir(source.path, { withFileTypes: true })
  } catch {
    state.missing += 1
    return
  }

  entries.sort((a, b) => a.name.localeCompare(b.name))
  for (const entry of entries) {
    if (files.length >= MAX_KNOWLEDGE_FILES) {
      state.truncated = true
      break
    }
    if (entry.isSymbolicLink()) continue
    if (entry.isDirectory()) {
      if (entry.name.startsWith('.') || IGNORED_DIRS.has(entry.name)) continue
      await collectSourceFiles({ ...source, path: path.join(source.path, entry.name) }, files, state, depth + 1)
      continue
    }
    if (!entry.isFile() || !isIndexableFile(entry.name)) continue
    const filePath = path.join(source.path, entry.name)
    try {
      const fileStat = await fs.promises.stat(filePath)
      if (fileStat.size > MAX_KNOWLEDGE_FILE_BYTES) {
        state.skipped += 1
        continue
      }
      files.push({ filePath, source, size: fileStat.size, mtimeMs: fileStat.mtimeMs })
    } catch {
      state.skipped += 1
    }
  }
}

function buildExcerpt(content, tokens) {
  const lower = content.toLowerCase()
  let index = -1
  for (const token of tokens) {
    const found = lower.indexOf(token)
    if (found >= 0 && (index < 0 || found < index)) index = found
  }
  const line = index < 0 ? 1 : content.slice(0, index).split(/\r?\n/).length
  const start = Math.max(0, (index < 0 ? 0 : index) - 100)
  const end = Math.min(content.length, start + MAX_EXCERPT_LENGTH)
  const text = content.slice(start, end).replace(/\s+/g, ' ').trim()
  return {
    excerpt: `${start > 0 ? '…' : ''}${text}${end < content.length ? '…' : ''}`,
    line
  }
}

function buildKnowledgeSignature(files, sources) {
  const hash = createHash('sha1')
  const sourceKeys = sources.map((source) => `${source.id}\t${source.type}\t${source.path}`).sort()
  hash.update(sourceKeys.join('\n'))
  hash.update('\0')
  const fileKeys = files
    .map((file) => `${normalizePathKey(file.filePath)}\t${file.size || 0}\t${Math.floor(file.mtimeMs || 0)}`)
    .sort()
  hash.update(fileKeys.join('\n'))
  return hash.digest('hex')
}

async function ensureKnowledgeIndex(files, sources, signature) {
  const state = await getKnowledgeIndexState()
  if (state?.signature === signature && Array.isArray(state.paths)) {
    return {
      paths: new Set(state.paths),
      indexedFiles: Number(state.indexedCount) || state.paths.length,
      fileCount: files.length,
      partial: state.partial === true
    }
  }

  const records: any[] = []
  let bytes = 0
  let partial = false
  for (const file of files) {
    if (bytes + (file.size || 0) > MAX_KNOWLEDGE_INDEX_BYTES && records.length) {
      partial = true
      break
    }
    let content
    try {
      content = await fs.promises.readFile(file.filePath, 'utf8')
    } catch {
      partial = true
      continue
    }
    if (!content || content.includes('\u0000')) {
      partial = true
      continue
    }
    const contentBytes = Buffer.byteLength(content, 'utf8')
    if (bytes + contentBytes > MAX_KNOWLEDGE_INDEX_BYTES && records.length) {
      partial = true
      break
    }
    records.push({
      id: knowledgeFileId(normalizePathKey(file.filePath)),
      path: file.filePath,
      sourceId: file.source.id,
      sourceLabel: file.source.label,
      label: path.basename(file.filePath) || file.filePath,
      content,
      size: file.size || contentBytes,
      modifiedAt: Math.floor(file.mtimeMs || 0)
    })
    bytes += contentBytes
  }
  if (records.length < files.length) partial = true

  const nextState = {
    signature,
    partial,
    fileCount: files.length,
    indexedCount: records.length,
    paths: records.map((record) => record.path),
    updatedAt: Date.now()
  }
  await replaceKnowledgeIndex(records, nextState)
  return {
    paths: new Set(nextState.paths),
    indexedFiles: records.length,
    fileCount: files.length,
    partial
  }
}

function scoreKnowledgeContent(content, label, tokens, phrase) {
  const lower = content.toLowerCase()
  const name = String(label || '').toLowerCase()
  let score = 0
  for (const token of tokens) {
    const hits = countOccurrences(lower, token)
    if (hits) score += hits * (token.length >= 4 ? 3 : 2)
    if (name.includes(token)) score += 6
  }
  if (phrase.length >= 3) score += countOccurrences(lower, phrase, 5) * 8
  return score
}

function buildKnowledgeResult({ filePath, sourceId, sourceLabel, label, content, tokens, phrase }) {
  const score = scoreKnowledgeContent(content, label, tokens, phrase)
  if (score <= 0) return null
  const { excerpt, line } = buildExcerpt(content, tokens)
  return {
    path: filePath,
    label: label || path.basename(filePath) || filePath,
    sourceId,
    sourceLabel,
    score,
    excerpt,
    line
  }
}

export async function searchKnowledge(input: any = {}) {
  const query = typeof input.query === 'string' ? input.query.trim() : ''
  if (!query) return { success: false, error: '请输入检索关键词' }
  if (query.length > 200) return { success: false, error: '检索关键词不能超过 200 字' }
  const topKRaw = Number(input.topK)
  const topK = Number.isFinite(topKRaw) ? Math.min(20, Math.max(1, Math.floor(topKRaw))) : 5

  const store = await readStore(KNOWLEDGE_FILE)
  const sources = readSources(store).filter((source) => source.enabled)
  if (sources.length === 0) {
    return {
      success: true,
      query,
      results: [],
      searchedFiles: 0,
      truncated: false,
      message: t('尚未启用外挂知识库来源')
    }
  }

  const tokens = tokenize(query)
  if (tokens.length === 0) {
    return { success: true, query, results: [], searchedFiles: 0, truncated: false, message: t('未提取到有效关键词') }
  }

  const collected: any[] = []
  const state = { truncated: false, missing: 0, skipped: 0 }
  for (const source of sources) {
    await collectSourceFiles(source, collected, state)
    if (collected.length >= MAX_KNOWLEDGE_FILES) {
      state.truncated = true
      break
    }
  }

  const seen = new Set<any>()
  const files = collected.filter((item) => {
    const key = normalizePathKey(item.filePath)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })

  const phrase = query.toLowerCase()
  const signature = buildKnowledgeSignature(files, sources)
  let indexInfo = null
  try {
    indexInfo = await ensureKnowledgeIndex(files, sources, signature)
  } catch (error) {
    log.warn('知识库索引不可用，回退到文件扫描:', error.message)
  }

  const results: any[] = []
  if (indexInfo) {
    try {
      const candidates = await findKnowledgeCandidates(tokens)
      for (const file of candidates) {
        const result = buildKnowledgeResult({
          filePath: file.path,
          sourceId: file.sourceId,
          sourceLabel: file.sourceLabel,
          label: file.label,
          content: file.content,
          tokens,
          phrase
        })
        if (result) results.push(result)
      }
    } catch (error) {
      log.warn('知识库索引检索失败，回退到文件扫描:', error.message)
      indexInfo = null
    }
  }

  const indexedPaths = indexInfo?.paths || new Set<any>()
  for (const item of files) {
    if (indexedPaths.has(item.filePath)) continue
    let content
    try {
      const stat = await fs.promises.stat(item.filePath)
      if (!stat.isFile() || stat.size > MAX_KNOWLEDGE_FILE_BYTES) continue
      content = await fs.promises.readFile(item.filePath, 'utf8')
    } catch {
      state.skipped += 1
      continue
    }
    if (!content || content.includes('\u0000')) continue
    const result = buildKnowledgeResult({
      filePath: item.filePath,
      sourceId: item.source.id,
      sourceLabel: item.source.label,
      label: path.basename(item.filePath),
      content,
      tokens,
      phrase
    })
    if (result) results.push(result)
  }

  results.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))
  const top = results.slice(0, topK).map((item, index) => ({
    ...item,
    citation: {
      id: `${item.sourceId}:${knowledgeFileId(normalizePathKey(item.path))}:${item.line}`,
      rank: index + 1,
      sourceId: item.sourceId,
      sourceLabel: item.sourceLabel,
      path: item.path,
      label: item.label,
      line: item.line,
      excerpt: item.excerpt,
      score: item.score
    }
  }))
  return {
    success: true,
    query,
    results: top,
    searchedFiles: files.length,
    truncated: state.truncated,
    missingSources: state.missing,
    skippedFiles: state.skipped,
    index: {
      indexedFiles: indexInfo?.indexedFiles || 0,
      fileCount: files.length,
      partial: indexInfo?.partial ?? true
    }
  }
}
