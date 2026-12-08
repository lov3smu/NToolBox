import path from 'node:path'
import fs from 'node:fs'
import { t } from '../../../services/i18n.js'
import { displayPath, isBaseRoot, resolveTarget } from './paths.js'
import { recordSnapshots } from './snapshots.js'

const PREVIEW_MAX_ITEMS = 50
const PREVIEW_MAX_SCAN = 5000

async function collectDeletePreview(target, basePath) {
  const items = []
  let total = 0
  let totalSize = 0
  let scanned = 0
  let truncated = false
  const stack = [target]

  while (stack.length > 0) {
    const current = stack.pop()
    const stat = await fs.promises.lstat(current).catch(() => null)
    if (!stat) continue

    scanned += 1
    if (scanned > PREVIEW_MAX_SCAN) {
      truncated = true
      break
    }

    total += 1
    if (stat.isDirectory()) {
      if (items.length < PREVIEW_MAX_ITEMS) {
        items.push({ path: `${displayPath(basePath, current)}/`, size: null })
      } else {
        truncated = true
      }
      const children = await fs.promises.readdir(current, { withFileTypes: true }).catch(() => [])
      for (const child of children) stack.push(path.join(current, child.name))
    } else {
      totalSize += stat.size
      if (items.length < PREVIEW_MAX_ITEMS) {
        items.push({ path: displayPath(basePath, current), size: stat.size })
      } else {
        truncated = true
      }
    }
  }

  return { total, totalSize, items, truncated }
}

async function copyEntry(source, destination, { overwrite, createDirs, recursive }) {
  const stat = await fs.promises.lstat(source)
  const isDirectory = stat.isDirectory()

  if (isDirectory && !recursive) {
    return { error: '复制目录需要设置 recursive=true' }
  }

  if (isDirectory && !overwrite) {
    const existing = await fs.promises.lstat(destination).catch(() => null)
    if (existing) {
      return { error: t('目标已存在；覆盖目录请设置 overwrite=true') }
    }
  }

  if (createDirs) {
    await fs.promises.mkdir(path.dirname(destination), { recursive: true })
  }

  await fs.promises.cp(source, destination, {
    recursive: isDirectory,
    force: overwrite,
    errorOnExist: !overwrite,
    preserveTimestamps: true
  })

  return { isDirectory }
}

async function moveEntry(source, destination, overwrite, createDirs) {
  if (overwrite) {
    await fs.promises.rm(destination, { recursive: true, force: true })
  }

  if (createDirs) {
    await fs.promises.mkdir(path.dirname(destination), { recursive: true })
  }

  try {
    await fs.promises.rename(source, destination)
    return
  } catch (error) {
    if (error.code !== 'EXDEV') throw error
  }

  const stat = await fs.promises.lstat(source)
  await fs.promises.cp(source, destination, {
    recursive: stat.isDirectory(),
    force: true,
    errorOnExist: false,
    preserveTimestamps: true
  })
  await fs.promises.rm(source, { recursive: true, force: false })
}

export async function copyAction({ action, params, context, base, target, relativePath }) {
  const destinationResult = resolveTarget(params.destination, base.basePath, context.isPathWithinBase, 'destination')
  if (destinationResult.error) return { success: false, error: destinationResult.error }

  if (destinationResult.target === target) {
    return { success: false, error: t('源路径与目标路径相同') }
  }
  if (context.isPathWithinBase(target, destinationResult.target)) {
    return { success: false, error: '目标不能是源路径的上级目录' }
  }

  const sourceStat = await fs.promises.lstat(target)
  if (sourceStat.isDirectory() && context.isPathWithinBase(destinationResult.target, target)) {
    return { success: false, error: '不能把目录复制到自身内部' }
  }

  const destination = displayPath(base.basePath, destinationResult.target)
  if (context.dryRun) {
    return {
      success: true,
      preview: {
        kind: 'transfer',
        mode: 'copy',
        from: relativePath,
        to: destination,
        overwrite: Boolean(params.overwrite)
      }
    }
  }

  const destinationExisting = await fs.promises.lstat(destinationResult.target).catch(() => null)
  const snapshots = destinationExisting ? await recordSnapshots(context, [destinationResult.target]) : []

  const result = await copyEntry(target, destinationResult.target, {
    overwrite: Boolean(params.overwrite),
    createDirs: Boolean(params.create_dirs),
    recursive: Boolean(params.recursive)
  })
  if (result.error) return { success: false, error: result.error }

  return {
    success: true,
    content: `已复制：${relativePath} -> ${destination}`,
    metadata: {
      action,
      path: relativePath,
      destination,
      snapshots: snapshots.length
    }
  }
}

export async function moveAction({ action, params, context, base, target, relativePath }) {
  const destinationResult = resolveTarget(params.destination, base.basePath, context.isPathWithinBase, 'destination')
  if (destinationResult.error) return { success: false, error: destinationResult.error }

  if (destinationResult.target === target) {
    return { success: false, error: t('源路径与目标路径相同') }
  }
  if (context.isPathWithinBase(target, destinationResult.target)) {
    return { success: false, error: '目标不能是源路径的上级目录' }
  }

  const sourceStat = await fs.promises.lstat(target)
  if (sourceStat.isDirectory() && context.isPathWithinBase(destinationResult.target, target)) {
    return { success: false, error: t('不能把目录移动到自身内部') }
  }

  const existing = await fs.promises.lstat(destinationResult.target).catch(() => null)
  if (existing && !params.overwrite) {
    return {
      success: false,
      error: `目标已存在：${displayPath(base.basePath, destinationResult.target)}；覆盖请设置 overwrite=true`
    }
  }

  const destination = displayPath(base.basePath, destinationResult.target)
  if (context.dryRun) {
    return {
      success: true,
      preview: {
        kind: 'transfer',
        mode: 'move',
        from: relativePath,
        to: destination,
        overwrite: Boolean(params.overwrite)
      }
    }
  }

  const snapshots = await recordSnapshots(context, existing ? [target, destinationResult.target] : [target])

  await moveEntry(target, destinationResult.target, Boolean(params.overwrite), Boolean(params.create_dirs))

  return {
    success: true,
    content: `已移动：${relativePath} -> ${destination}`,
    metadata: {
      action,
      path: relativePath,
      destination,
      snapshots: snapshots.length
    }
  }
}

export async function deleteAction({ action, params, context, base, target, relativePath }) {
  if (params.confirm !== true) {
    return { success: false, error: '删除操作需要显式设置 confirm=true' }
  }

  if (await isBaseRoot(target, base.basePath)) {
    return { success: false, error: '拒绝删除 base_path 根目录' }
  }

  const stat = await fs.promises.lstat(target)
  if (stat.isDirectory() && !params.recursive) {
    return { success: false, error: `删除目录需要设置 recursive=true：${relativePath}` }
  }

  if (context.dryRun) {
    const preview = await collectDeletePreview(target, base.basePath)
    return {
      success: true,
      preview: {
        kind: 'delete',
        path: relativePath,
        type: stat.isDirectory() ? 'directory' : 'file',
        total: preview.total,
        totalSize: preview.totalSize,
        items: preview.items,
        truncated: preview.truncated
      }
    }
  }

  const snapshots = await recordSnapshots(context, [target])
  await fs.promises.rm(target, { recursive: Boolean(params.recursive), force: false })

  return {
    success: true,
    content: `已删除：${relativePath}`,
    metadata: {
      action,
      path: relativePath,
      type: stat.isDirectory() ? 'directory' : 'file',
      snapshots: snapshots.length
    }
  }
}
