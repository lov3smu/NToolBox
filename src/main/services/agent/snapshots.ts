import path from 'node:path'
import fs from 'node:fs'
import { app } from 'electron'
import { log } from '../../utils'
import { t } from '../i18n'
import { isPathWithinBase } from '../../utils/sanitize'
import { signHmacSha256, verifyHmacSha256 } from '../../utils/crypto'
import { recordSnapshot, pruneArtifacts } from '../sqlite/artifactRepository'

const MAX_ENTRIES = 50
const MAX_FILE_BYTES = 5 * 1024 * 1024
const MAX_DIRECTORY_FILES = 500
const MAX_DIRECTORY_BYTES = 20 * 1024 * 1024
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000

let cleanedUp = false
let cleanupPromise: Promise<void> | null = null

function snapshotsRoot() {
  return path.join(app.getPath('userData'), 'agent', 'snapshots')
}

function normalizeStoreId(requestId) {
  const safe = String(requestId || '')
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .slice(0, 80)
  return safe || `run-${Date.now()}`
}

function storeDir(requestId) {
  return path.join(snapshotsRoot(), normalizeStoreId(requestId))
}

async function pathExists(target) {
  try {
    await fs.promises.lstat(target)
    return true
  } catch {
    return false
  }
}

async function copyLimited(source, destination, budget) {
  const stat = await fs.promises.lstat(source)
  if (stat.isDirectory()) {
    budget.files += 1
    if (budget.files > MAX_DIRECTORY_FILES) {
      throw new Error(`目录文件数超过快照上限（${MAX_DIRECTORY_FILES} 个），已拒绝执行`)
    }
    await fs.promises.mkdir(destination, { recursive: true })
    const entries = await fs.promises.readdir(source, { withFileTypes: true })
    for (const entry of entries) {
      await copyLimited(path.join(source, entry.name), path.join(destination, entry.name), budget)
    }
    return
  }

  budget.files += 1
  budget.bytes += stat.size
  if (budget.bytes > MAX_DIRECTORY_BYTES) {
    throw new Error(`目录大小超过快照上限（${Math.round(MAX_DIRECTORY_BYTES / 1024 / 1024)}MB），已拒绝执行`)
  }
  await fs.promises.mkdir(path.dirname(destination), { recursive: true })
  await fs.promises.copyFile(source, destination)
}

async function cleanupOldSnapshots() {
  if (cleanedUp) return
  if (cleanupPromise) return cleanupPromise
  cleanupPromise = (async () => {
    try {
      const root = snapshotsRoot()
      const entries = await fs.promises.readdir(root, { withFileTypes: true }).catch(() => [])
      const now = Date.now()
      for (const entry of entries) {
        if (!entry.isDirectory()) continue
        const dir = path.join(root, entry.name)
        const stat = await fs.promises.stat(dir).catch(() => null)
        if (stat && now - stat.mtimeMs > RETENTION_MS) {
          await fs.promises.rm(dir, { recursive: true, force: true })
        }
      }
      await pruneArtifacts(now - RETENTION_MS).catch(() => {})
      cleanedUp = true
    } catch (error) {
      log.warn('清理历史快照失败:', error.message)
    } finally {
      cleanupPromise = null
    }
  })()
  return cleanupPromise
}

// 清单签名只覆盖恢复所需的字段，字段顺序固定，避免 JSON 重新格式化影响校验。
// 旧版快照没有签名，无法证明 workspace/entries 未被篡改，恢复时明确拒绝。
function manifestPayload(manifest) {
  return JSON.stringify({
    requestId: manifest?.requestId,
    workspace: manifest?.workspace,
    createdAt: manifest?.createdAt,
    entries: Array.isArray(manifest?.entries)
      ? manifest.entries.map((entry) => ({
          id: entry?.id,
          path: entry?.path,
          existed: entry?.existed,
          kind: entry?.kind
        }))
      : []
  })
}

function signManifest(manifest) {
  return {
    algorithm: 'hmac-sha256',
    value: signHmacSha256(manifestPayload(manifest))
  }
}

function verifyManifestSignature(manifest) {
  const signature = manifest?.signature
  if (!signature) return 'missing'
  if (signature.algorithm !== 'hmac-sha256' || typeof signature.value !== 'string') return 'invalid'
  try {
    return verifyHmacSha256(manifestPayload(manifest), signature.value) ? 'valid' : 'invalid'
  } catch {
    return 'invalid'
  }
}

export function createSnapshotStore(requestId, options: any = {}) {
  const dir = storeDir(requestId)
  const conversationId = String(options.conversationId || '')
  // 记录会话工作区，撤销时用于收敛目标路径，防止被篡改的清单写出工作区
  const workspacePath = options.workspacePath ? path.resolve(String(options.workspacePath)) : ''
  const entries: any[] = []
  let initialized = false

  async function ensureStore() {
    if (initialized) return
    await fs.promises.mkdir(path.join(dir, 'files'), { recursive: true })
    initialized = true
  }

  async function writeManifest() {
    const manifest = {
      requestId: normalizeStoreId(requestId),
      workspace: workspacePath,
      createdAt: Date.now(),
      entries: entries.map((entry) => ({
        id: entry.id,
        path: entry.path,
        existed: entry.existed,
        kind: entry.kind
      }))
    }
    const signed = { ...manifest, signature: signManifest(manifest) }
    await fs.promises.writeFile(path.join(dir, 'manifest.json'), JSON.stringify(signed, null, 2), 'utf8')
    void recordSnapshot({
      requestId: manifest.requestId,
      conversationId,
      fileCount: entries.length,
      directory: dir,
      createdAt: manifest.createdAt
    }).catch((error) => log.warn('写入快照索引失败:', error.message))
  }

  async function record(target) {
    const absolute = path.resolve(String(target))
    if (entries.length >= MAX_ENTRIES) {
      throw new Error(`本次执行的文件变更超过快照上限（${MAX_ENTRIES} 个），已停止执行`)
    }

    if (!cleanedUp) await cleanupOldSnapshots()
    await ensureStore()

    const stat = await fs.promises.lstat(absolute).catch(() => null)
    const existed = Boolean(stat)
    const kind = stat?.isDirectory() ? 'directory' : 'file'
    const id = `s${entries.length + 1}`

    if (existed) {
      const backup = path.join(dir, 'files', id)
      if (kind === 'file' && stat.size > MAX_FILE_BYTES) {
        throw new Error(`文件超过快照上限（${Math.round(MAX_FILE_BYTES / 1024 / 1024)}MB），无法备份，已拒绝执行`)
      }
      await copyLimited(absolute, backup, { files: 0, bytes: 0 })
    }

    const entry = { id, path: absolute, existed, kind }
    entries.push(entry)
    await writeManifest()
    return { id: entry.id, path: absolute, existed, kind }
  }

  return {
    record,
    entries: () =>
      entries.map((entry) => ({
        id: entry.id,
        path: entry.path,
        existed: entry.existed,
        kind: entry.kind
      }))
  }
}

export async function restoreSnapshot(requestId) {
  const dir = storeDir(requestId)
  if (!isPathWithinBase(dir, snapshotsRoot())) {
    return { success: false, error: t('快照目录无效，已拒绝撤销') }
  }
  let manifest

  try {
    manifest = JSON.parse(await fs.promises.readFile(path.join(dir, 'manifest.json'), 'utf8'))
  } catch {
    return { success: false, error: t('没有可撤销的文件变更') }
  }

  // 恢复范围完全由清单决定，必须先确认清单未被篡改，再读取 workspace/entries
  const signatureStatus = verifyManifestSignature(manifest)
  if (signatureStatus === 'missing') {
    return {
      success: false,
      error: t('旧版快照缺少签名，已不再支持撤销，请重新执行操作')
    }
  }
  if (signatureStatus !== 'valid') {
    return {
      success: false,
      error: t('快照清单签名校验失败，可能已被篡改，已拒绝撤销')
    }
  }

  const entries = Array.isArray(manifest?.entries) ? manifest.entries : []
  if (entries.length === 0) {
    return { success: false, error: t('没有可撤销的文件变更') }
  }
  // 旧版快照没有工作区信息，无法安全判断目标范围，直接拒绝
  const workspaceRaw = typeof manifest?.workspace === 'string' ? manifest.workspace.trim() : ''
  const workspacePath = workspaceRaw ? path.resolve(workspaceRaw) : ''
  if (!workspacePath || !path.isAbsolute(workspacePath)) {
    return { success: false, error: t('快照缺少工作区信息，无法安全撤销') }
  }

  const backupRoot = path.join(dir, 'files')
  const errors: any[] = []
  let restored = 0

  for (const entry of [...entries].reverse()) {
    const target = typeof entry?.path === 'string' ? path.resolve(entry.path) : ''
    if (!target || path.parse(target).root === target) {
      errors.push(`跳过不安全的路径：${entry?.path || '未知'}`)
      continue
    }
    // 目标必须位于创建快照时的会话工作区内
    if (!isPathWithinBase(target, workspacePath)) {
      errors.push(t('跳过工作区外的路径：{p0}', { p0: target }))
      continue
    }

    try {
      if (entry.existed) {
        const backupId = String(entry.id || '')
        const backup = path.join(backupRoot, backupId)
        if (!/^s\d+$/.test(backupId) || !isPathWithinBase(backup, backupRoot)) {
          errors.push(`跳过不安全的快照：${backupId || '未知'}`)
          continue
        }
        if (!(await pathExists(backup))) {
          errors.push(`快照缺失：${target}`)
          continue
        }
        await fs.promises.rm(target, { recursive: true, force: true })
        await fs.promises.mkdir(path.dirname(target), { recursive: true })
        await copyLimited(backup, target, { files: 0, bytes: 0 })
      } else {
        await fs.promises.rm(target, { recursive: true, force: true })
      }
      restored += 1
    } catch (error) {
      errors.push(`${target}：${error.message}`)
    }
  }

  if (errors.length === 0) {
    await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {})
  }

  return {
    success: errors.length === 0,
    restored,
    total: entries.length,
    errors
  }
}
