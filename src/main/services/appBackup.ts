// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
// 应用级备份/恢复：数据库快照（VACUUM INTO）+ 配置（含 .dbkey）+ 用户数据目录
// 备份写入用户选择的目录；恢复只接受白名单条目，并先把当前数据快照到 restore-safety
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { APP_BACKUP_AUTO_INTERVAL_MS, normalizeAppBackupConfig } from '../../shared/appBackupSettings'
import { log } from '../utils/index'
import { getConfigDir, getDataDir } from '../utils/path'
import { writeFileAtomic } from '../utils/atomicFile'
import { closeStorage, getDatabasePath, getStorage } from './sqlite/index'
import { getConfig } from './config'
import { t } from './i18n'

export const APP_BACKUP_TYPE = 'ntoolbox-app-backup'
export const APP_BACKUP_VERSION = 1

const MANIFEST_FILE = 'manifest.json'
const MAX_MANIFEST_BYTES = 512 * 1024
const PENDING_RESTORE_TTL = 10 * 60 * 1000
const DB_ENTRY = 'database/ntoolbox.db'
const BACKUP_DIR_PATTERN = /^ntoolbox-backup-/

const BACKUP_FILES = [
  { entry: 'config/config.json', resolve: () => path.join(getConfigDir(), 'config.json') },
  { entry: 'config/.dbkey', resolve: () => path.join(getConfigDir(), '.dbkey') },
  { entry: 'config/managed-profile.json', resolve: () => path.join(getConfigDir(), 'managed-profile.json') },
  { entry: 'data/password-vault.json', resolve: () => path.join(getDataDir(), 'password-vault.json') },
  { entry: 'data/profiles.json', resolve: () => path.join(getDataDir(), 'profiles.json') },
  { entry: 'data/plugins.json', resolve: () => path.join(getDataDir(), 'plugins.json') },
  { entry: 'data/skill-approvals.json', resolve: () => path.join(getDataDir(), 'skill-approvals.json') },
  { entry: 'data/mcp-server.json', resolve: () => path.join(getDataDir(), 'mcp-server.json') },
  { entry: 'data/scheduled-tasks.json', resolve: () => path.join(getDataDir(), 'scheduled-tasks.json') },
  { entry: 'data/automation-rules.json', resolve: () => path.join(getDataDir(), 'automation-rules.json') },
  { entry: 'data/markdown-recents.json', resolve: () => path.join(getDataDir(), 'markdown-recents.json') }
]

const BACKUP_DIRS = [
  { entry: 'data/memory', resolve: () => path.join(getDataDir(), 'memory') },
  { entry: 'data/skills', resolve: () => path.join(getDataDir(), 'skills') },
  { entry: 'data/plugins', resolve: () => path.join(getDataDir(), 'plugins') },
  { entry: 'data/plugin-storage', resolve: () => path.join(getDataDir(), 'plugin-storage') },
  { entry: 'data/agent/snapshots', resolve: () => path.join(getDataDir(), 'agent', 'snapshots') },
  { entry: 'data/mcp', resolve: () => path.join(getDataDir(), 'mcp') }
]

// config/* 不会在恢复时删除，避免旧备份缺少密钥文件时把当前配置清理掉
function isDeletableEntry(entry) {
  return entry.startsWith('data/')
}

let pendingRestore = null
let busy = false

function pad(value) {
  return String(value).padStart(2, '0')
}

export function backupDirName(date = new Date()) {
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  return `ntoolbox-backup-${stamp}`
}

async function statSafe(target) {
  try {
    return await fs.promises.stat(target)
  } catch {
    return null
  }
}

async function chmodSafe(target, mode) {
  if (process.platform === 'win32') return
  await fs.promises.chmod(target, mode).catch(() => {})
}

function safeBackupPath(dir, entry) {
  if (typeof entry !== 'string' || !entry) return ''
  const base = path.resolve(dir)
  const target = path.resolve(base, ...entry.split('/'))
  if (target !== base && !target.startsWith(base + path.sep)) return ''
  return target
}

function hashFile(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = fs.createReadStream(file)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex')))
    stream.on('error', reject)
  })
}

async function listFiles(dir) {
  const files: any[] = []
  const stack = [dir]
  while (stack.length) {
    const current = stack.pop()
    let entries
    try {
      entries = await fs.promises.readdir(current, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const target = path.join(current, entry.name)
      if (entry.isDirectory()) stack.push(target)
      else if (entry.isFile()) files.push(target)
    }
  }
  return files
}

// 目录校验值：按相对路径排序后逐个累加“相对路径 + 文件 sha256”，与平台/遍历顺序无关
async function dirMetrics(dir) {
  const base = path.resolve(dir)
  const files = await listFiles(dir)
  const rows: any[] = []
  let bytes = 0
  for (const file of files) {
    const stat = await statSafe(file)
    if (!stat) continue
    bytes += stat.size
    rows.push({ relative: path.relative(base, file).split(path.sep).join('/'), file })
  }
  rows.sort((a, b) => (a.relative < b.relative ? -1 : a.relative > b.relative ? 1 : 0))
  const aggregate = createHash('sha256')
  for (const row of rows) {
    aggregate.update(row.relative)
    aggregate.update('\0')
    aggregate.update(await hashFile(row.file))
    aggregate.update('\n')
  }
  return { files: rows.length, bytes, sha256: aggregate.digest('hex') }
}

async function uniqueBackupDir(parentDir) {
  const base = backupDirName()
  for (let index = 1; index <= 50; index += 1) {
    const name = index === 1 ? base : `${base}-${index}`
    const target = path.join(parentDir, name)
    if (!(await statSafe(target))) return target
  }
  return path.join(parentDir, `${base}-${Date.now().toString(36)}`)
}

function summarize(manifest) {
  const entries = Array.isArray(manifest?.entries) ? manifest.entries : []
  const summary = {
    createdAt: Number(manifest?.createdAt) || 0,
    appVersion: typeof manifest?.appVersion === 'string' ? manifest.appVersion : '',
    platform: typeof manifest?.platform === 'string' ? manifest.platform : '',
    fileCount: 0,
    totalBytes: 0,
    hasDatabase: false,
    hasConfig: false,
    hasVault: false
  }
  for (const entry of entries) {
    summary.fileCount += entry.kind === 'dir' ? Number(entry.files) || 0 : 1
    summary.totalBytes += Number(entry.bytes) || 0
    if (entry.path === DB_ENTRY) summary.hasDatabase = Number(entry.bytes) > 0
    if (entry.path === 'config/config.json') summary.hasConfig = true
    if (entry.path === 'data/password-vault.json') summary.hasVault = true
  }
  return summary
}

async function readManifest(dir) {
  const manifestPath = path.join(dir, MANIFEST_FILE)
  const stat = await statSafe(manifestPath)
  if (!stat?.isFile() || stat.size > MAX_MANIFEST_BYTES) {
    return { success: false, error: t('所选目录不是有效的 NToolBox 备份') }
  }
  let manifest
  try {
    manifest = JSON.parse(await fs.promises.readFile(manifestPath, 'utf8'))
  } catch {
    return { success: false, error: t('所选目录不是有效的 NToolBox 备份') }
  }
  if (!manifest || manifest.type !== APP_BACKUP_TYPE || !Array.isArray(manifest.entries)) {
    return { success: false, error: t('所选目录不是有效的 NToolBox 备份') }
  }
  if (Number(manifest.version) > APP_BACKUP_VERSION) {
    return { success: false, error: t('备份格式版本不受支持') }
  }
  return { success: true, manifest }
}

// 旧版备份没有 sha256 字段：跳过校验但仍检查文件是否存在
async function verifyBackup(dir, manifest) {
  let checked = 0
  let skipped = 0
  for (const entry of manifest.entries) {
    if (!entry || typeof entry.path !== 'string' || !entry.path) continue
    const target = safeBackupPath(dir, entry.path)
    if (!target) return { ok: false, error: t('备份清单包含无效路径：{p0}', { p0: entry.path }) }
    const stat = await statSafe(target)
    const isDir = entry.kind === 'dir'
    if (isDir ? !stat?.isDirectory() : !stat?.isFile()) {
      return { ok: false, error: t('备份文件缺失：{p0}', { p0: entry.path }) }
    }
    const expected = typeof entry.sha256 === 'string' ? entry.sha256.toLowerCase() : ''
    if (!/^[a-f0-9]{64}$/.test(expected)) {
      skipped += 1
      continue
    }
    const actual = isDir ? (await dirMetrics(target)).sha256 : await hashFile(target)
    if (actual !== expected) {
      return { ok: false, error: t('备份校验失败：{p0} 内容已被修改', { p0: entry.path }) }
    }
    checked += 1
  }
  return { ok: true, checked, skipped }
}

async function buildRestorePlan(dir, manifest) {
  const included = new Set(
    manifest.entries.filter((entry) => entry && typeof entry.path === 'string').map((entry) => entry.path)
  )
  const items: any[] = []
  const push = async (entry, resolve, kind) => {
    const exists = Boolean(await statSafe(resolve()))
    if (included.has(entry)) {
      items.push({ path: entry, kind, action: exists ? 'overwrite' : 'add' })
      return
    }
    if (isDeletableEntry(entry) && exists) items.push({ path: entry, kind, action: 'delete' })
  }

  const dbExists = Boolean(await statSafe(getDatabasePath()))
  if (included.has(DB_ENTRY)) items.push({ path: DB_ENTRY, kind: 'file', action: dbExists ? 'overwrite' : 'add' })

  for (const { entry, resolve } of BACKUP_FILES) await push(entry, resolve, 'file')
  for (const { entry, resolve } of BACKUP_DIRS) await push(entry, resolve, 'dir')
  return {
    overwrite: items.filter((item) => item.action === 'overwrite').length,
    add: items.filter((item) => item.action === 'add').length,
    delete: items.filter((item) => item.action === 'delete').length,
    items
  }
}

export async function createAppBackup(parentDir) {
  if (busy) return { success: false, error: t('已有备份或恢复操作正在进行') }
  if (typeof parentDir !== 'string' || !path.isAbsolute(parentDir)) {
    return { success: false, error: t('请选择有效的备份目录') }
  }
  const parentStat = await statSafe(parentDir)
  if (!parentStat?.isDirectory()) return { success: false, error: t('请选择有效的备份目录') }

  busy = true
  let targetDir = ''
  try {
    targetDir = await uniqueBackupDir(parentDir)
    await fs.promises.mkdir(targetDir, { recursive: true, mode: 0o700 })
    const entries: any[] = []

    const dbSource = getDatabasePath()
    if (await statSafe(dbSource)) {
      const dbTarget = path.join(targetDir, 'database', 'ntoolbox.db')
      await fs.promises.mkdir(path.dirname(dbTarget), { recursive: true, mode: 0o700 })
      const db = await getStorage()
      await db.run('VACUUM INTO ?', [dbTarget])
      await chmodSafe(dbTarget, 0o600)
      const stat = await statSafe(dbTarget)
      entries.push({ path: DB_ENTRY, kind: 'file', bytes: stat?.size || 0, sha256: await hashFile(dbTarget) })
    }

    for (const { entry, resolve } of BACKUP_FILES) {
      const source = resolve()
      const stat = await statSafe(source)
      if (!stat?.isFile()) continue
      const target = path.join(targetDir, ...entry.split('/'))
      await fs.promises.mkdir(path.dirname(target), { recursive: true, mode: 0o700 })
      await fs.promises.copyFile(source, target)
      await chmodSafe(target, 0o600)
      const copied = await statSafe(target)
      entries.push({
        path: entry,
        kind: 'file',
        bytes: copied?.size || 0,
        sha256: await hashFile(target)
      })
    }

    for (const { entry, resolve } of BACKUP_DIRS) {
      const source = resolve()
      const stat = await statSafe(source)
      if (!stat?.isDirectory()) continue
      const target = path.join(targetDir, ...entry.split('/'))
      await fs.promises.cp(source, target, { recursive: true })
      const metrics = await dirMetrics(target)
      entries.push({ path: entry, kind: 'dir', files: metrics.files, bytes: metrics.bytes, sha256: metrics.sha256 })
    }

    const manifest = {
      type: APP_BACKUP_TYPE,
      version: APP_BACKUP_VERSION,
      checksum: 'sha256',
      createdAt: Date.now(),
      appVersion: typeof app?.getVersion === 'function' ? app.getVersion() : '',
      platform: process.platform,
      entries
    }
    const manifestPath = path.join(targetDir, MANIFEST_FILE)
    await writeFileAtomic(manifestPath, JSON.stringify(manifest, null, 2), 'utf8')
    await chmodSafe(manifestPath, 0o600)
    return { success: true, path: targetDir, manifest, summary: summarize(manifest) }
  } catch (error) {
    log.error('创建应用备份失败:', error)
    if (targetDir) await fs.promises.rm(targetDir, { recursive: true, force: true }).catch(() => {})
    return { success: false, error: t('创建应用备份失败：{p0}', { p0: error.message }) }
  } finally {
    busy = false
  }
}

export async function inspectAppBackup(dir) {
  // 每次检查都重置待恢复目录：检查失败的目录绝不能用于恢复
  pendingRestore = null
  if (typeof dir !== 'string' || !path.isAbsolute(dir)) {
    return { success: false, error: t('请选择有效的备份目录') }
  }
  const stat = await statSafe(dir)
  if (!stat?.isDirectory()) return { success: false, error: t('请选择有效的备份目录') }
  const parsed = await readManifest(dir)
  if (!parsed.success) return parsed
  const summary = summarize(parsed.manifest)
  if (summary.fileCount === 0) return { success: false, error: t('所选备份目录为空') }
  const integrity = await verifyBackup(dir, parsed.manifest)
  if (!integrity.ok) return { success: false, error: integrity.error }
  const plan = await buildRestorePlan(dir, parsed.manifest)
  pendingRestore = { dir, inspectedAt: Date.now() }
  return {
    success: true,
    path: dir,
    manifest: parsed.manifest,
    summary,
    plan,
    integrity: { checked: integrity.checked, skipped: integrity.skipped }
  }
}

async function snapshotSafetyCopy() {
  const parent = path.join(getDataDir(), 'restore-safety')
  await fs.promises.mkdir(parent, { recursive: true, mode: 0o700 })
  const safetyDir = await uniqueBackupDir(parent)
  await fs.promises.mkdir(safetyDir, { recursive: true, mode: 0o700 })
  const dbSource = getDatabasePath()
  if (await statSafe(dbSource)) {
    const db = await getStorage()
    const dbTarget = path.join(safetyDir, 'ntoolbox.db')
    await db.run('VACUUM INTO ?', [dbTarget])
    await chmodSafe(dbTarget, 0o600)
  }
  // 安全副本覆盖恢复会触碰的全部白名单条目，便于恢复失败后手工回退
  for (const { entry, resolve } of BACKUP_FILES) {
    const source = resolve()
    const stat = await statSafe(source)
    if (!stat?.isFile()) continue
    const target = path.join(safetyDir, ...entry.split('/'))
    await fs.promises.mkdir(path.dirname(target), { recursive: true, mode: 0o700 })
    await fs.promises.copyFile(source, target)
    await chmodSafe(target, 0o600)
  }
  for (const { entry, resolve } of BACKUP_DIRS) {
    const source = resolve()
    const stat = await statSafe(source)
    if (!stat?.isDirectory()) continue
    const target = path.join(safetyDir, ...entry.split('/'))
    await fs.promises.mkdir(path.dirname(target), { recursive: true, mode: 0o700 })
    await fs.promises.cp(source, target, { recursive: true })
  }
  return safetyDir
}

export async function restoreAppBackup() {
  if (busy) return { success: false, error: t('已有备份或恢复操作正在进行') }
  if (!pendingRestore || Date.now() - pendingRestore.inspectedAt > PENDING_RESTORE_TTL) {
    pendingRestore = null
    return { success: false, error: t('请先选择并检查备份目录') }
  }
  const { dir } = pendingRestore
  const parsed = await readManifest(dir)
  if (!parsed.success) return parsed
  // 检查与恢复之间文件可能被改动，恢复前再校验一次
  const integrity = await verifyBackup(dir, parsed.manifest)
  if (!integrity.ok) return { success: false, error: integrity.error }
  const included = new Set(
    parsed.manifest.entries.filter((entry) => entry && typeof entry.path === 'string').map((entry) => entry.path)
  )

  busy = true
  let safetyPath = ''
  try {
    safetyPath = await snapshotSafetyCopy()
    await closeStorage()

    const dbSource = path.join(dir, 'database', 'ntoolbox.db')
    if (await statSafe(dbSource)) {
      const dbTarget = getDatabasePath()
      await fs.promises.mkdir(path.dirname(dbTarget), { recursive: true })
      for (const suffix of ['', '-wal', '-shm']) {
        await fs.promises.rm(`${dbTarget}${suffix}`, { force: true })
      }
      await fs.promises.copyFile(dbSource, dbTarget)
      await chmodSafe(dbTarget, 0o600)
    }

    for (const { entry, resolve } of BACKUP_FILES) {
      const source = safeBackupPath(dir, entry)
      const stat = source ? await statSafe(source) : null
      if (stat?.isFile()) {
        const target = resolve()
        await fs.promises.mkdir(path.dirname(target), { recursive: true })
        await fs.promises.copyFile(source, target)
        await chmodSafe(target, 0o600)
      } else if (!included.has(entry) && isDeletableEntry(entry)) {
        await fs.promises.rm(resolve(), { force: true })
      }
    }

    for (const { entry, resolve } of BACKUP_DIRS) {
      const source = safeBackupPath(dir, entry)
      const stat = source ? await statSafe(source) : null
      const target = resolve()
      if (stat?.isDirectory()) {
        await fs.promises.rm(target, { recursive: true, force: true })
        await fs.promises.cp(source, target, { recursive: true })
      } else if (!included.has(entry) && isDeletableEntry(entry)) {
        await fs.promises.rm(target, { recursive: true, force: true })
      }
    }

    pendingRestore = null
    return { success: true, safetyPath, restartRequired: true }
  } catch (error) {
    log.error('恢复应用备份失败:', error)
    // 保持应用可继续运行：重新打开（可能已部分恢复的）数据库
    await getStorage().catch(() => {})
    return {
      success: false,
      safetyPath,
      error: t('恢复应用备份失败：{p0}', { p0: error.message })
    }
  } finally {
    busy = false
  }
}

async function latestBackupTime(parentDir) {
  let entries
  try {
    entries = await fs.promises.readdir(parentDir, { withFileTypes: true })
  } catch {
    return 0
  }
  let latest = 0
  for (const entry of entries) {
    if (!entry.isDirectory() || !BACKUP_DIR_PATTERN.test(entry.name)) continue
    const stat = await statSafe(path.join(parentDir, entry.name))
    if (stat) latest = Math.max(latest, stat.mtimeMs)
  }
  return latest
}

export async function pruneAppBackups(parentDir, keep) {
  const retention = Math.max(1, Math.floor(Number(keep)) || 1)
  let entries
  try {
    entries = await fs.promises.readdir(parentDir, { withFileTypes: true })
  } catch {
    return { kept: 0, removed: [] }
  }
  const backups: any[] = []
  for (const entry of entries) {
    if (!entry.isDirectory() || !BACKUP_DIR_PATTERN.test(entry.name)) continue
    const stat = await statSafe(path.join(parentDir, entry.name))
    if (stat) backups.push({ name: entry.name, mtime: stat.mtimeMs })
  }
  backups.sort((a, b) => b.mtime - a.mtime)
  const removed: any[] = []
  for (const item of backups.slice(retention)) {
    try {
      await fs.promises.rm(path.join(parentDir, item.name), { recursive: true, force: true })
      removed.push(item.name)
    } catch (error) {
      log.warn('清理旧应用备份失败:', error.message)
    }
  }
  return { kept: Math.min(backups.length, retention), removed }
}

export async function runAutoBackup(config = getConfig(), { force = false, now = Date.now() } = {}) {
  const settings = normalizeAppBackupConfig(config?.app?.backup)
  if (!settings.auto_enabled || !settings.directory) return { success: false, skipped: true }
  if (!path.isAbsolute(settings.directory)) return { success: false, skipped: true, error: t('自动备份目录无效') }
  const stat = await statSafe(settings.directory)
  if (!stat?.isDirectory()) return { success: false, skipped: true, error: t('自动备份目录不存在') }
  const latest = await latestBackupTime(settings.directory)
  if (!force && latest && now - latest < APP_BACKUP_AUTO_INTERVAL_MS) {
    return { success: false, skipped: true, reason: 'interval' }
  }
  const result = await createAppBackup(settings.directory)
  if (!result.success) return result
  const pruned = await pruneAppBackups(settings.directory, settings.keep)
  return { ...result, pruned }
}
