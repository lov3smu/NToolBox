import path from 'node:path'
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { log } from '../../../utils'
import { t } from '../../i18n'
import { replaceMemoryEntries } from '../../sqlite/dbToolsRepository'
import {
  GLOBAL_DIR_NAME,
  LEGACY_GLOBAL_FILE,
  LEGACY_PROJECTS_FILE,
  MAX_CONTENT_LENGTH,
  MAX_ENTRIES,
  MAX_TAGS,
  MAX_TAG_LENGTH,
  MIGRATED_SUFFIX
} from './constants'
import { getMemoryDir, getProjectMemoryDir, isDirectory, memoryPath } from './paths'

export async function readStore(name) {
  const target = memoryPath(name)
  if (!target) return null
  try {
    const raw = await fs.promises.readFile(target, 'utf8')
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch (error) {
    if (error.code !== 'ENOENT') log.warn(`读取记忆文件失败（${name}）:`, error.message)
    return null
  }
}

export async function writeStore(name, data) {
  const dir = getMemoryDir()
  if (!dir) throw new Error(t('记忆目录不可用'))
  await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 })
  const target = path.join(dir, name)
  const temp = `${target}.${process.pid}.tmp`
  try {
    await fs.promises.writeFile(temp, JSON.stringify(data, null, 2), 'utf8')
    await fs.promises.rename(temp, target)
    if (process.platform !== 'win32') {
      await fs.promises.chmod(target, 0o600).catch(() => {})
    }
  } catch (error) {
    await fs.promises.rm(temp, { force: true }).catch(() => {})
    throw error
  }
}

export function normalizeTags(tags) {
  const list = Array.isArray(tags) ? tags : typeof tags === 'string' ? tags.split(/[,，]/) : []
  const result: any[] = []
  for (const item of list) {
    const value = String(item ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_TAG_LENGTH)
    if (value && !result.includes(value)) result.push(value)
    if (result.length >= MAX_TAGS) break
  }
  return result
}

function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null
  const content = typeof raw.content === 'string' ? raw.content.trim().slice(0, MAX_CONTENT_LENGTH) : ''
  if (!content) return null
  const createdAt = Number(raw.createdAt) || Date.now()
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : randomUUID(),
    content,
    tags: normalizeTags(raw.tags),
    source: raw.source === 'ai' ? 'ai' : 'user',
    createdAt,
    updatedAt: Number(raw.updatedAt) || createdAt
  }
}

function normalizeEntries(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set<any>()
  const entries: any[] = []
  for (const item of value) {
    const entry = normalizeEntry(item)
    if (!entry || seen.has(entry.id)) continue
    seen.add(entry.id)
    entries.push(entry)
  }
  return entries
}

function readGlobalEntries(store) {
  return normalizeEntries(store?.entries)
}

function readProjects(store) {
  const projects: any = {}
  const raw = store?.projects
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return projects
  for (const [key, value] of Object.entries(raw)) {
    if (!value || typeof value !== 'object') continue
    const item: any = value
    projects[key] = {
      path: typeof item.path === 'string' && item.path ? item.path : key,
      entries: normalizeEntries(item.entries),
      updatedAt: Number(item.updatedAt) || 0
    }
  }
  return projects
}

function normalizeSource(raw) {
  if (!raw || typeof raw !== 'object') return null
  if (raw.type !== 'directory' && raw.type !== 'file') return null
  const target = typeof raw.path === 'string' ? raw.path.trim() : ''
  if (!target) return null
  const addedAt = Number(raw.addedAt) || Date.now()
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : randomUUID(),
    type: raw.type,
    path: target,
    label: typeof raw.label === 'string' && raw.label ? raw.label : path.basename(target) || target,
    enabled: raw.enabled !== false,
    addedAt,
    updatedAt: Number(raw.updatedAt) || addedAt
  }
}

export function readSources(store) {
  if (!Array.isArray(store?.sources)) return []
  const seen = new Set<any>()
  return store.sources.map(normalizeSource).filter((source) => {
    if (!source || seen.has(source.id)) return false
    seen.add(source.id)
    return true
  })
}

function sortEntries(entries) {
  return entries.slice().sort((a, b) => b.updatedAt - a.updatedAt)
}

function sanitizeEntryId(id) {
  const value = String(id || '').replace(/[^A-Za-z0-9_-]/g, '')
  return value || randomUUID()
}

function entryFileName(entry) {
  return `${sanitizeEntryId(entry.id)}.md`
}

function serializeEntry(entry) {
  return [
    '---',
    `id: ${entry.id}`,
    `tags: ${entry.tags.join(', ')}`,
    `source: ${entry.source}`,
    `createdAt: ${entry.createdAt}`,
    `updatedAt: ${entry.updatedAt}`,
    '---',
    entry.content,
    ''
  ].join('\n')
}

export function parseEntryFile(raw, fallbackId) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw)
  if (!match) return null
  const meta: any = {}
  for (const line of match[1].split(/\r?\n/)) {
    const index = line.indexOf(':')
    if (index <= 0) continue
    meta[line.slice(0, index).trim()] = line.slice(index + 1).trim()
  }
  return normalizeEntry({
    id: meta.id || fallbackId,
    content: raw.slice(match[0].length),
    tags: meta.tags,
    source: meta.source,
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt
  })
}

function isEntryFileName(name) {
  return name.endsWith('.md') && !name.startsWith('.')
}

export async function readEntryFiles(dir, limit = MAX_ENTRIES) {
  if (!dir) return []
  let names
  try {
    names = await fs.promises.readdir(dir)
  } catch (error) {
    if (error.code !== 'ENOENT') log.warn(`读取记忆目录失败（${dir}）:`, error.message)
    return []
  }
  const files: any[] = []
  for (const name of names) {
    if (!isEntryFileName(name)) continue
    const filePath = path.join(dir, name)
    try {
      const stat = await fs.promises.stat(filePath)
      if (stat.isFile()) files.push({ filePath, mtime: stat.mtimeMs })
    } catch {
      // ignore vanished files
    }
  }
  files.sort((a, b) => b.mtime - a.mtime)
  const entries: any[] = []
  for (const item of files.slice(0, limit)) {
    try {
      const raw = await fs.promises.readFile(item.filePath, 'utf8')
      const entry = parseEntryFile(raw, path.basename(item.filePath, '.md'))
      if (entry) entries.push(entry)
    } catch (error) {
      log.warn(`读取记忆文件失败（${item.filePath}）:`, error.message)
    }
  }
  return sortEntries(entries)
}

export async function countEntryFiles(dir) {
  if (!dir) return 0
  try {
    const names = await fs.promises.readdir(dir)
    return names.filter(isEntryFileName).length
  } catch {
    return 0
  }
}

export async function writeEntryFile(dir, entry) {
  if (!dir) throw new Error(t('记忆目录不可用'))
  await fs.promises.mkdir(dir, { recursive: true })
  const target = path.join(dir, entryFileName(entry))
  const temp = `${target}.${process.pid}.${Date.now()}.tmp`
  try {
    await fs.promises.writeFile(temp, serializeEntry(entry), 'utf8')
    await fs.promises.rename(temp, target)
  } catch (error) {
    await fs.promises.rm(temp, { force: true }).catch(() => {})
    throw error
  }
  return target
}

export async function findEntryFile(dir, id) {
  if (!dir || !id) return ''
  const direct = path.join(dir, `${sanitizeEntryId(id)}.md`)
  try {
    await fs.promises.access(direct)
    return direct
  } catch {
    // fall through to scan
  }
  let names
  try {
    names = await fs.promises.readdir(dir)
  } catch {
    return ''
  }
  for (const name of names) {
    if (!isEntryFileName(name)) continue
    const filePath = path.join(dir, name)
    try {
      const entry = parseEntryFile(await fs.promises.readFile(filePath, 'utf8'), path.basename(name, '.md'))
      if (entry?.id === id) return filePath
    } catch {
      // ignore unreadable files
    }
  }
  return ''
}

export async function clearMemoryDir(dir) {
  if (!dir) return 0
  let names
  try {
    names = await fs.promises.readdir(dir)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return 0
  }
  let removed = 0
  for (const name of names) {
    if (!isEntryFileName(name)) continue
    await fs.promises.rm(path.join(dir, name), { force: true })
    removed += 1
  }
  return removed
}

const migrationPromises = new Map<any, any>()
let indexQueue: Promise<void> = Promise.resolve()

export function syncMemoryIndex(scope, dir, workspace = '', entries = null): Promise<void> {
  const run = indexQueue
    .catch(() => {})
    .then(async () => {
      try {
        const list = entries || (dir ? await readEntryFiles(dir) : [])
        await replaceMemoryEntries(scope, workspace, list)
      } catch (error) {
        log.warn('同步记忆索引失败:', error.message)
      }
    })
  indexQueue = run.catch(() => {})
  return run
}

async function migrateLegacyStores(root) {
  const globalStore = await readStore(LEGACY_GLOBAL_FILE)
  if (globalStore) {
    const entries = readGlobalEntries(globalStore)
    let failed = false
    for (const entry of entries) {
      try {
        await writeEntryFile(path.join(root, GLOBAL_DIR_NAME), entry)
      } catch (error) {
        failed = true
        log.warn('迁移全局记忆失败:', error.message)
      }
    }
    if (!failed) {
      await fs.promises
        .rename(path.join(root, LEGACY_GLOBAL_FILE), path.join(root, `${LEGACY_GLOBAL_FILE}${MIGRATED_SUFFIX}`))
        .catch(() => {})
    }
  }

  const projectsStore = await readStore(LEGACY_PROJECTS_FILE)
  if (projectsStore) {
    const projects = readProjects(projectsStore)
    let failed = false
    for (const project of Object.values(projects) as any[]) {
      if (!project.path || project.entries.length === 0) continue
      const dir = getProjectMemoryDir(project.path)
      if (!dir || !(await isDirectory(project.path))) {
        // 工作区暂时不存在：保留旧文件以便恢复，不能静默丢弃记忆
        failed = true
        log.warn(`迁移项目记忆跳过：工作区不存在（${project.path}）`)
        continue
      }
      for (const entry of project.entries) {
        try {
          await writeEntryFile(dir, entry)
        } catch (error) {
          failed = true
          log.warn('迁移项目记忆失败:', error.message)
        }
      }
    }
    if (!failed) {
      await fs.promises
        .rename(path.join(root, LEGACY_PROJECTS_FILE), path.join(root, `${LEGACY_PROJECTS_FILE}${MIGRATED_SUFFIX}`))
        .catch(() => {})
    }
  }
}

export function ensureMigrated() {
  const root = getMemoryDir()
  if (!root) return Promise.resolve()
  if (!migrationPromises.has(root)) {
    migrationPromises.set(
      root,
      migrateLegacyStores(root).catch((error) => {
        log.warn('迁移旧版记忆失败:', error.message)
      })
    )
  }
  return migrationPromises.get(root)
}
