import fs from 'node:fs'
import { formatSize, isBinary } from './common.js'
import { displayPath, resolveTarget } from './paths.js'

const MAX_BATCH_READ_FILES = 10
const READ_WINDOW_MAX_BYTES = 5 * 1024 * 1024

async function readHead(target, maxBytes) {
  const handle = await fs.promises.open(target, 'r')
  try {
    const buffer = Buffer.alloc(maxBytes)
    const { bytesRead } = await handle.read(buffer, 0, maxBytes, 0)
    return buffer.subarray(0, bytesRead)
  } finally {
    await handle.close()
  }
}

async function readFileContent(target, relativePath, maxBytes, options: any = {}) {
  const stat = await fs.promises.stat(target)
  if (!stat.isFile()) {
    return { error: `不是文件：${relativePath}` }
  }

  const readLimit = Math.max(1, Math.min(Number(maxBytes) || 204800, 1048576))
  const offset = Math.max(0, Math.floor(Number(options.offset) || 0))
  const maxLines = Math.max(0, Math.floor(Number(options.maxLines) || 0))

  if (offset > 0 || maxLines > 0) {
    if (stat.size > READ_WINDOW_MAX_BYTES) {
      return {
        error: `文件超过 ${formatSize(READ_WINDOW_MAX_BYTES)}，无法分段读取；请先用 search 定位关键行，或改用更小的文件：${relativePath}`
      }
    }

    const buffer = await fs.promises.readFile(target)
    if (isBinary(buffer)) {
      return { error: `文件疑似二进制内容，无法按文本读取：${relativePath}` }
    }

    const allLines = buffer.toString('utf8').split('\n')
    const totalLines = allLines.length
    const start = Math.min(offset, totalLines)
    const end = maxLines > 0 ? Math.min(start + maxLines, totalLines) : totalLines
    let windowBuffer = Buffer.from(allLines.slice(start, end).join('\n'), 'utf8')
    const byteTruncated = windowBuffer.length > readLimit
    if (byteTruncated) {
      windowBuffer = windowBuffer.subarray(0, readLimit)
    }

    let content = windowBuffer.toString('utf8')
    const hasMore = end < totalLines || byteTruncated
    if (hasMore) {
      const hint = byteTruncated
        ? `本次返回第 ${start + 1}–${end} 行已超过 ${formatSize(readLimit)} 字节上限，可减小 max_lines`
        : `文件共 ${totalLines} 行，本次返回第 ${start + 1}–${end} 行；继续读取请传 offset=${end}`
      content += `\n\n[内容已截断：${hint}]`
    }

    return {
      content,
      metadata: {
        path: relativePath,
        size: stat.size,
        returnedBytes: windowBuffer.length,
        truncated: hasMore,
        lines: byteTruncated ? content.split('\n').length : Math.max(0, end - start),
        totalLines,
        offset: start,
        endLine: end,
        windowed: true,
        modified: stat.mtime.toISOString()
      }
    }
  }

  const truncated = stat.size > readLimit
  const buffer = truncated ? await readHead(target, readLimit) : await fs.promises.readFile(target)
  if (isBinary(buffer)) {
    return { error: `文件疑似二进制内容，无法按文本读取：${relativePath}` }
  }

  let content = buffer.toString('utf8')
  if (truncated) {
    content += `\n\n[内容已截断：文件共 ${formatSize(stat.size)}，本次仅返回前 ${formatSize(readLimit)}；可用 offset/max_lines 按行分段读取，或先 search 定位后读取]`
  }

  return {
    content,
    metadata: {
      path: relativePath,
      size: stat.size,
      returnedBytes: buffer.length,
      truncated,
      lines: content.split('\n').length,
      totalLines: content.split('\n').length,
      offset: 0,
      endLine: content.split('\n').length,
      windowed: false,
      modified: stat.mtime.toISOString()
    }
  }
}

export async function readBatch(paths, basePath, isPathWithinBase, maxBytes) {
  if (paths.length === 0) {
    return { success: false, error: 'paths 不能为空' }
  }
  if (paths.length > MAX_BATCH_READ_FILES) {
    return { success: false, error: `一次最多读取 ${MAX_BATCH_READ_FILES} 个文件，请分批调用` }
  }

  const files = []
  const failed = []
  const blocks = []

  for (const [index, item] of paths.entries()) {
    const resolved = resolveTarget(item, basePath, isPathWithinBase, `paths[${index}]`)
    if (resolved.error) {
      failed.push({ path: typeof item === 'string' ? item : String(item ?? ''), error: resolved.error })
      continue
    }

    const relativePath = displayPath(basePath, resolved.target)
    let file
    try {
      file = await readFileContent(resolved.target, relativePath, maxBytes)
    } catch (error) {
      failed.push({ path: relativePath, error: error.message || String(error) })
      continue
    }
    if (file.error) {
      failed.push({ path: relativePath, error: file.error })
      continue
    }

    files.push(file.metadata)
    blocks.push(`===== ${relativePath}（${formatSize(file.metadata.size)}） =====\n${file.content}`)
  }

  if (files.length === 0) {
    return {
      success: false,
      error: `批量读取失败：${failed.map((item) => `${item.path}（${item.error}）`).join('；')}`,
      metadata: { action: 'read', files, failed }
    }
  }

  const summary = `批量读取 ${files.length}/${paths.length} 个文件${failed.length ? `（失败 ${failed.length} 个）` : ''}`
  const failedText = failed.length
    ? `\n\n[未读取：${failed.map((item) => `${item.path}（${item.error}）`).join('；')}]`
    : ''

  return {
    success: true,
    content: `${summary}\n\n${blocks.join('\n\n')}${failedText}`,
    metadata: {
      action: 'read',
      requested: paths.length,
      files,
      failed,
      truncated: files.some((file) => file.truncated)
    }
  }
}

export async function readAction({ action, target, relativePath, maxBytes, lineOffset, maxLines }) {
  const file = await readFileContent(target, relativePath, maxBytes, {
    offset: lineOffset,
    maxLines
  })
  if (file.error) {
    return { success: false, error: file.error }
  }

  return {
    success: true,
    content: file.content,
    metadata: { action, ...file.metadata }
  }
}
