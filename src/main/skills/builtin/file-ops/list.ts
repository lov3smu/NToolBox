import path from 'node:path'
import fs from 'node:fs'
import { formatSize } from './common.js'

async function listDirectory(target, limit) {
  const entries = await fs.promises.readdir(target, { withFileTypes: true })
  entries.sort((a, b) => {
    if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1
    return a.name.localeCompare(b.name)
  })

  const selected = entries.slice(0, limit)
  const items = []

  for (const entry of selected) {
    const item: any = {
      name: entry.name,
      type: entry.isDirectory() ? 'directory' : entry.isSymbolicLink() ? 'symlink' : 'file'
    }

    if (item.type === 'file') {
      try {
        item.size = (await fs.promises.lstat(path.join(target, entry.name))).size
      } catch {
        item.size = null
      }
    }

    items.push(item)
  }

  return { items, total: entries.length, truncated: entries.length > items.length }
}

export async function listAction({ action, target, relativePath, limit }) {
  const stat = await fs.promises.stat(target)
  if (!stat.isDirectory()) {
    return { success: false, error: `不是目录：${relativePath}` }
  }

  const result = await listDirectory(target, limit)
  const lines = result.items.map((item) => {
    if (item.type === 'directory') return `- [目录] ${item.name}/`
    if (item.type === 'symlink') return `- [链接] ${item.name}`
    return `- [文件] ${item.name}${item.size === null ? '' : ` (${formatSize(item.size)})`}`
  })

  let content = `目录：${relativePath}（共 ${result.total} 项）\n${lines.join('\n')}`
  if (result.truncated) content += `\n... 还有 ${result.total - result.items.length} 项未显示`

  return {
    success: true,
    content,
    metadata: {
      action,
      path: relativePath,
      total: result.total,
      returned: result.items.length,
      truncated: result.truncated,
      items: result.items
    }
  }
}

export async function statAction({ action, target, relativePath }) {
  const stat = await fs.promises.lstat(target)
  const type = stat.isDirectory() ? 'directory' : stat.isFile() ? 'file' : stat.isSymbolicLink() ? 'symlink' : 'other'

  const content = [
    `路径：${relativePath}`,
    `类型：${type}`,
    `大小：${formatSize(stat.size)}`,
    `修改时间：${stat.mtime.toISOString()}`,
    `创建时间：${stat.birthtime.toISOString()}`,
    `权限：${(stat.mode & 0o777).toString(8)}`
  ].join('\n')

  return {
    success: true,
    content,
    metadata: {
      action,
      path: relativePath,
      type,
      size: stat.size,
      modified: stat.mtime.toISOString(),
      created: stat.birthtime.toISOString(),
      mode: (stat.mode & 0o777).toString(8)
    }
  }
}
