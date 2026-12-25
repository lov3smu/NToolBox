import path from 'node:path'
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { t } from '../../i18n'
import { getConfig } from '../../config'
import { getKnowledgeIndexState } from '../../sqlite/knowledgeRepository'
import { KNOWLEDGE_FILE, MAX_ENTRIES, MEMORY_SEARCH_DEFAULT_LIMIT, MEMORY_SIMILARITY_THRESHOLD } from './constants'
import { getGlobalMemoryDir, getProjectMemoryDir, isDirectory, pathAvailable, removeDirIfEmpty } from './paths'
import {
  clearMemoryDir,
  countEntryFiles,
  ensureMigrated,
  findEntryFile,
  normalizeTags,
  parseEntryFile,
  readEntryFiles,
  readSources,
  readStore,
  syncMemoryIndex,
  writeEntryFile
} from './store'
import { contentSimilarity, countOccurrences, tokenize, validateContent } from './text'

export async function getMemoryOverview(workspacePath = '') {
  await ensureMigrated()
  const [globalEntries, knowledgeStore, indexState] = await Promise.all([
    readEntryFiles(getGlobalMemoryDir()),
    readStore(KNOWLEDGE_FILE),
    getKnowledgeIndexState().catch(() => null)
  ])
  const projectDir = getProjectMemoryDir(workspacePath)
  const projectEntries = projectDir ? await readEntryFiles(projectDir) : []
  const resolvedWorkspace = projectDir ? path.resolve(workspacePath.trim()) : ''
  await syncMemoryIndex('global', getGlobalMemoryDir(), '', globalEntries)
  if (projectDir) await syncMemoryIndex('project', projectDir, resolvedWorkspace, projectEntries)
  const sources = readSources(knowledgeStore)
  const knowledge = await Promise.all(
    sources.map(async (source) => ({ ...source, available: await pathAvailable(source.path) }))
  )
  const config = getConfig()

  return {
    success: true,
    global: globalEntries,
    project: projectEntries,
    projectPath: resolvedWorkspace,
    globalDir: getGlobalMemoryDir(),
    projectDir,
    knowledge,
    knowledgeEnabled: knowledge.filter((source) => source.enabled).length,
    knowledgeIndex: indexState
      ? {
          indexedCount: Number(indexState.indexedCount) || 0,
          fileCount: Number(indexState.fileCount) || 0,
          partial: indexState.partial === true,
          updatedAt: Number(indexState.updatedAt) || 0
        }
      : null,
    autoCapture: config?.memory?.auto_capture !== false
  }
}

const mutationQueues = new Map<string, Promise<void>>()

function memoryLockKey(scope, workspacePath) {
  if (scope !== 'project') return 'global'
  const raw = typeof workspacePath === 'string' ? workspacePath.trim() : ''
  if (!raw) return 'project:'
  try {
    return `project:${path.resolve(raw)}`
  } catch {
    return `project:${raw}`
  }
}

// 同一记忆目录的读改写必须串行，避免并发 add/update 基于旧列表互相覆盖
function withMemoryLock<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = mutationQueues.get(key) || Promise.resolve()
  const run = previous.catch(() => {}).then(task)
  const tail = run.then(
    () => {},
    () => {}
  )
  mutationQueues.set(key, tail)
  tail.then(() => {
    if (mutationQueues.get(key) === tail) mutationQueues.delete(key)
  })
  return run
}

function resolveProjectTarget(workspacePath) {
  const dir = getProjectMemoryDir(workspacePath)
  if (!dir) return { error: t('项目记忆需要先绑定工作区') }
  return { dir, workspace: path.resolve(String(workspacePath).trim()) }
}

export async function addMemory(input: any = {}) {
  const scope = input?.scope
  return withMemoryLock(memoryLockKey(scope, input?.workspacePath), () => addMemoryLocked(input))
}

async function addMemoryLocked(input: any = {}) {
  const scope = input.scope
  if (scope !== 'global' && scope !== 'project') {
    return { success: false, error: 'scope 必须是 global 或 project' }
  }
  const validation = validateContent(input.content)
  if (validation.error) return { success: false, error: validation.error }
  await ensureMigrated()

  const tags = normalizeTags(input.tags)
  const source = input.source === 'ai' ? 'ai' : 'user'
  const now = Date.now()
  const entry = { id: randomUUID(), content: validation.content, tags, source, createdAt: now, updatedAt: now }

  let dir
  let workspace = ''
  if (scope === 'global') {
    dir = getGlobalMemoryDir()
  } else {
    const target = resolveProjectTarget(input.workspacePath)
    if (target.error) return { success: false, error: target.error }
    if (!(await isDirectory(target.workspace))) {
      return { success: false, error: t('工作区目录不存在，无法保存项目记忆') }
    }
    dir = target.dir
    workspace = target.workspace
  }

  const entries = await readEntryFiles(dir)
  const existing = entries.find(
    (item) =>
      item.content === entry.content || contentSimilarity(item.content, entry.content) >= MEMORY_SIMILARITY_THRESHOLD
  )
  if (existing) {
    if (tags.length) existing.tags = normalizeTags([...(existing.tags || []), ...tags])
    existing.updatedAt = now
    await writeEntryFile(dir, existing)
    await syncMemoryIndex(scope, dir, workspace)
    return { success: true, entry: existing, duplicated: true }
  }
  if ((await countEntryFiles(dir)) >= MAX_ENTRIES) {
    return {
      success: false,
      error: `${scope === 'global' ? '全局' : '项目'}记忆已达上限（${MAX_ENTRIES} 条），请先清理旧记忆`
    }
  }
  await writeEntryFile(dir, entry)
  await syncMemoryIndex(scope, dir, workspace)
  return { success: true, entry }
}

export async function updateMemory(input: any = {}) {
  const scope = input?.scope
  return withMemoryLock(memoryLockKey(scope, input?.workspacePath), () => updateMemoryLocked(input))
}

async function updateMemoryLocked(input: any = {}) {
  const scope = input.scope
  if (scope !== 'global' && scope !== 'project') {
    return { success: false, error: 'scope 必须是 global 或 project' }
  }
  if (typeof input.id !== 'string' || !input.id) return { success: false, error: t('缺少记忆 ID') }
  const validation = validateContent(input.content)
  if (validation.error) return { success: false, error: validation.error }
  await ensureMigrated()

  const tags = input.tags === undefined ? undefined : normalizeTags(input.tags)
  const now = Date.now()

  let dir
  let workspace = ''
  if (scope === 'global') {
    dir = getGlobalMemoryDir()
  } else {
    const target = resolveProjectTarget(input.workspacePath)
    if (target.error) return { success: false, error: target.error }
    dir = target.dir
    workspace = target.workspace
  }

  const existingFile = await findEntryFile(dir, input.id)
  if (!existingFile) return { success: false, error: t('记忆不存在或已被删除') }
  let entry
  try {
    entry = parseEntryFile(await fs.promises.readFile(existingFile, 'utf8'), input.id)
  } catch {
    entry = null
  }
  if (!entry) return { success: false, error: t('记忆文件无法读取') }
  entry.content = validation.content
  if (tags) entry.tags = tags
  entry.updatedAt = now
  const nextFile = await writeEntryFile(dir, entry)
  if (nextFile !== existingFile) await fs.promises.rm(existingFile, { force: true })
  await syncMemoryIndex(scope, dir, workspace)
  return { success: true, entry }
}

export async function removeMemory(input: any = {}) {
  const scope = input?.scope
  return withMemoryLock(memoryLockKey(scope, input?.workspacePath), () => removeMemoryLocked(input))
}

async function removeMemoryLocked(input: any = {}) {
  const scope = input.scope
  if (scope !== 'global' && scope !== 'project') {
    return { success: false, error: 'scope 必须是 global 或 project' }
  }
  if (typeof input.id !== 'string' || !input.id) return { success: false, error: t('缺少记忆 ID') }
  await ensureMigrated()

  let dir
  let workspace = ''
  if (scope === 'global') {
    dir = getGlobalMemoryDir()
  } else {
    const target = resolveProjectTarget(input.workspacePath)
    if (target.error) return { success: false, error: target.error }
    dir = target.dir
    workspace = target.workspace
  }
  const existingFile = await findEntryFile(dir, input.id)
  if (!existingFile) return { success: false, error: t('记忆不存在或已被删除') }
  await fs.promises.rm(existingFile, { force: true })
  await syncMemoryIndex(scope, dir, workspace)
  return { success: true }
}

export async function clearMemory(input: any = {}) {
  const scope = input?.scope
  return withMemoryLock(memoryLockKey(scope, input?.workspacePath), () => clearMemoryLocked(input))
}

async function clearMemoryLocked(input: any = {}) {
  const scope = input.scope
  if (scope !== 'global' && scope !== 'project') {
    return { success: false, error: 'scope 必须是 global 或 project' }
  }
  await ensureMigrated()

  if (scope === 'global') {
    await clearMemoryDir(getGlobalMemoryDir())
    await syncMemoryIndex('global', getGlobalMemoryDir(), '')
    return { success: true }
  }

  const target = resolveProjectTarget(input.workspacePath)
  if (target.error) return { success: false, error: target.error }
  await clearMemoryDir(target.dir)
  await syncMemoryIndex('project', target.dir, target.workspace)
  return { success: true }
}

export async function clearProjectMemory(input: any = {}) {
  const workspacePath = typeof input === 'string' ? input : input?.workspacePath
  return withMemoryLock(memoryLockKey('project', workspacePath), () => clearProjectMemoryLocked(workspacePath))
}

async function clearProjectMemoryLocked(workspacePath) {
  await ensureMigrated()
  const dir = getProjectMemoryDir(workspacePath)
  if (!dir) return { success: false, error: '缺少工作区路径' }
  const removed = await clearMemoryDir(dir)
  await removeDirIfEmpty(dir)
  await removeDirIfEmpty(path.dirname(dir))
  await syncMemoryIndex('project', dir, path.resolve(String(workspacePath).trim()))
  return { success: true, removed }
}

export async function searchMemory(input: any = {}) {
  const query = typeof input.query === 'string' ? input.query.trim() : ''
  if (!query) return { success: false, error: '请输入检索关键词' }
  if (query.length > 200) return { success: false, error: '检索关键词不能超过 200 字' }
  const limitRaw = Number(input.limit)
  const limit = Number.isFinite(limitRaw)
    ? Math.min(20, Math.max(1, Math.floor(limitRaw)))
    : MEMORY_SEARCH_DEFAULT_LIMIT
  const scope = input.scope === 'project' || input.scope === 'global' ? input.scope : 'all'
  const tokens = tokenize(query)
  await ensureMigrated()

  const candidates: any[] = []
  if (scope !== 'project') {
    for (const entry of await readEntryFiles(getGlobalMemoryDir())) candidates.push({ scope: 'global', entry })
  }
  const projectDir = scope === 'global' ? '' : getProjectMemoryDir(input.workspacePath)
  if (projectDir) {
    for (const entry of await readEntryFiles(projectDir)) candidates.push({ scope: 'project', entry })
  }

  const phrase = query.toLowerCase()
  const now = Date.now()
  const results: any[] = []
  for (const item of candidates) {
    const haystack = `${item.entry.content} ${item.entry.tags.join(' ')}`.toLowerCase()
    let score = 0
    for (const token of tokens) {
      const hits = countOccurrences(haystack, token, 5)
      if (hits) score += hits * (token.length >= 4 ? 3 : 2)
    }
    for (const tag of item.entry.tags) {
      const lower = tag.toLowerCase()
      if (lower.includes(phrase) || tokens.some((token) => lower.includes(token))) score += 3
    }
    if (score <= 0) continue
    const ageDays = Math.max(0, (now - item.entry.updatedAt) / 86400000)
    results.push({
      scope: item.scope,
      ...item.entry,
      score: Math.round((score + Math.max(0, 4 - ageDays / 15)) * 100) / 100
    })
  }
  results.sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))
  return { success: true, query, scope, total: results.length, results: results.slice(0, limit) }
}
