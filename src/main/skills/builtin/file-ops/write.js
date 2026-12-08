import path from 'node:path'
import fs from 'node:fs'
import { computeLineDiff } from '../../../utils/textDiff.js'
import { countOccurrences, formatSize, isBinary } from './common.js'
import { recordSnapshots } from './snapshots.js'

const PREVIEW_MAX_BYTES = 512 * 1024
const EDIT_MAX_BYTES = 1024 * 1024

export async function editAction({ action, params, context, target, relativePath }) {
  if (typeof params.old_string !== 'string' || params.old_string.length === 0) {
    return { success: false, error: 'edit 需要非空的 old_string 参数' }
  }
  if (typeof params.new_string !== 'string') {
    return { success: false, error: 'edit 需要 new_string 参数（可为空字符串）' }
  }

  const stat = await fs.promises.stat(target).catch(() => null)
  if (!stat?.isFile()) {
    return { success: false, error: `文件不存在或不是普通文件：${relativePath}` }
  }
  if (stat.size > EDIT_MAX_BYTES) {
    return {
      success: false,
      error: `文件超过局部编辑上限（${formatSize(EDIT_MAX_BYTES)}）：${relativePath}；请先用 search 定位后分段编辑`
    }
  }

  const buffer = await fs.promises.readFile(target)
  if (isBinary(buffer)) {
    return { success: false, error: `文件疑似二进制内容，无法编辑：${relativePath}` }
  }

  const oldContent = buffer.toString('utf8')
  const replaceAll = params.replace_all === true
  const matches = countOccurrences(oldContent, params.old_string)
  if (matches === 0) {
    return {
      success: false,
      error: `未找到要替换的内容：${relativePath}；old_string 需与文件文本完全一致（含缩进）`
    }
  }
  if (matches > 1 && !replaceAll) {
    return {
      success: false,
      error: `old_string 在文件中匹配 ${matches} 处，无法确定替换目标：${relativePath}；请补充上下文使其唯一，或设置 replace_all=true`
    }
  }

  const nextContent = replaceAll
    ? oldContent.split(params.old_string).join(params.new_string)
    : oldContent.replace(params.old_string, params.new_string)
  const replacements = replaceAll ? matches : 1

  if (context.dryRun) {
    const diff = computeLineDiff(oldContent, nextContent)
    return {
      success: true,
      preview: {
        kind: 'diff',
        path: relativePath,
        added: diff.added,
        removed: diff.removed,
        truncated: diff.truncated,
        approximate: diff.approximate,
        lines: diff.lines,
        oldSize: stat.size,
        newSize: Buffer.byteLength(nextContent, 'utf8')
      }
    }
  }

  const snapshots = await recordSnapshots(context, [target])
  await fs.promises.writeFile(target, nextContent, 'utf8')

  const nextStat = await fs.promises.stat(target)
  return {
    success: true,
    content: `已替换 ${replacements} 处：${relativePath}（${formatSize(nextStat.size)}）`,
    metadata: {
      action,
      path: relativePath,
      replacements,
      size: nextStat.size,
      snapshots: snapshots.length
    }
  }
}

export async function writeAction({ action, params, context, target, relativePath }) {
  if (typeof params.content !== 'string') {
    return { success: false, error: `${action === 'write' ? '写入' : '追加'}需要 content 参数（可为空字符串）` }
  }

  const existing = await fs.promises.lstat(target).catch(() => null)
  if (existing && !existing.isFile()) {
    return { success: false, error: `目标不是文件：${relativePath}` }
  }
  if (action === 'write' && existing && params.overwrite === false) {
    return { success: false, error: `文件已存在：${relativePath}；已按 overwrite=false 拒绝覆盖` }
  }

  if (context.dryRun) {
    let oldContent = ''
    if (existing) {
      if (existing.size > PREVIEW_MAX_BYTES) {
        return {
          success: true,
          preview: { kind: 'summary', path: relativePath, text: '文件较大，本次不展示差异预览' }
        }
      }
      const buffer = await fs.promises.readFile(target)
      if (isBinary(buffer)) {
        return {
          success: true,
          preview: { kind: 'summary', path: relativePath, text: '目标为二进制文件，本次不展示差异预览' }
        }
      }
      oldContent = buffer.toString('utf8')
    }

    const nextContent = action === 'write' ? params.content : oldContent + params.content
    const diff = computeLineDiff(oldContent, nextContent)
    return {
      success: true,
      preview: {
        kind: 'diff',
        path: relativePath,
        added: diff.added,
        removed: diff.removed,
        truncated: diff.truncated,
        approximate: diff.approximate,
        lines: diff.lines,
        oldSize: existing?.size ?? 0,
        newSize: Buffer.byteLength(nextContent, 'utf8')
      }
    }
  }

  if (params.create_dirs) {
    await fs.promises.mkdir(path.dirname(target), { recursive: true })
  }

  const snapshots = await recordSnapshots(context, [target])

  if (action === 'write') {
    await fs.promises.writeFile(target, params.content, 'utf8')
  } else {
    await fs.promises.appendFile(target, params.content, 'utf8')
  }

  const stat = await fs.promises.stat(target)
  return {
    success: true,
    content: `${action === 'write' ? '已写入' : '已追加'}：${relativePath}（${formatSize(stat.size)}）`,
    metadata: { action, path: relativePath, size: stat.size, snapshots: snapshots.length }
  }
}

export async function mkdirAction({ action, context, target, relativePath }) {
  const existing = await fs.promises.stat(target).catch(() => null)
  if (context.dryRun) {
    return {
      success: true,
      preview: { kind: 'summary', path: relativePath, text: existing ? '目录已存在' : '创建新目录' }
    }
  }

  const snapshots = await recordSnapshots(context, [target])
  await fs.promises.mkdir(target, { recursive: true })

  return {
    success: true,
    content: existing ? `目录已存在：${relativePath}` : `已创建目录：${relativePath}`,
    metadata: { action, path: relativePath, created: !existing, snapshots: snapshots.length }
  }
}
