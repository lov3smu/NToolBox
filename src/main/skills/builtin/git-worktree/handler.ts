import { execFile } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const GIT_TIMEOUT = 15000
const GIT_MAX_BUFFER = 1024 * 1024

async function runGit(root, args) {
  try {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd: root,
      timeout: GIT_TIMEOUT,
      maxBuffer: GIT_MAX_BUFFER,
      windowsHide: true
    })
    return { ok: true, stdout: stdout || '', stderr: stderr || '' }
  } catch (error) {
    return {
      ok: false,
      stdout: error?.stdout || '',
      stderr: error?.stderr || '',
      error: error?.message || String(error)
    }
  }
}

function rootOf(context) {
  const root = typeof context?.workspacePath === 'string' ? context.workspacePath.trim() : ''
  if (!root) throw new Error('请先绑定 Git 工作区')
  return path.resolve(root)
}

function parseWorktreeList(text) {
  const entries = []
  let current = null
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.trim()) {
      if (current) entries.push(current)
      current = null
      continue
    }
    const index = line.indexOf(' ')
    const key = index < 0 ? line : line.slice(0, index)
    const value = index < 0 ? '' : line.slice(index + 1)
    if (key === 'worktree') {
      if (current) entries.push(current)
      current = { path: value, head: '', branch: '', bare: false, detached: false, locked: false, prunable: false }
      continue
    }
    if (!current) continue
    if (key === 'HEAD') current.head = value
    else if (key === 'branch') current.branch = value.replace(/^refs\/heads\//, '')
    else if (key === 'bare') current.bare = true
    else if (key === 'detached') current.detached = true
    else if (key === 'locked') current.locked = true
    else if (key === 'prunable') current.prunable = true
  }
  if (current) entries.push(current)
  return entries
}

function resolveWorktreePath(root, value) {
  const raw = String(value || '').trim()
  if (!raw) throw new Error('缺少 worktree_path')
  if (path.isAbsolute(raw)) return path.normalize(raw)
  return path.resolve(root, '..', raw)
}

export default async function handler(params, context) {
  try {
    const root = rootOf(context)
    const action = String(params?.action || 'list').trim()
    if (action === 'list') {
      const result = await runGit(root, ['worktree', 'list', '--porcelain'])
      if (!result.ok) return { success: false, error: result.error }
      const worktrees = parseWorktreeList(result.stdout)
      return {
        success: true,
        content: worktrees.length
          ? worktrees.map((item) => `${item.path}${item.branch ? ' [' + item.branch + ']' : ''}`).join('\n')
          : '当前仓库没有 worktree',
        metadata: { worktrees }
      }
    }

    if (action === 'create') {
      const target = resolveWorktreePath(root, params.worktree_path)
      const branch = String(params.branch || '').trim()
      const base = String(params.base_ref || 'HEAD').trim()
      const args = ['worktree', 'add']
      if (branch) args.push('-b', branch)
      args.push(target)
      if (base) args.push(base)
      const result = await runGit(root, args)
      if (!result.ok) return { success: false, error: result.error }
      return { success: true, content: `Git worktree 已创建：${target}`, metadata: { path: target, branch, base } }
    }

    if (action === 'remove') {
      const target = resolveWorktreePath(root, params.worktree_path)
      const args = ['worktree', 'remove', target]
      if (params.force) args.push('--force')
      const result = await runGit(root, args)
      if (!result.ok) return { success: false, error: result.error }
      return { success: true, content: `Git worktree 已移除：${target}`, metadata: { path: target } }
    }

    return { success: false, error: `不支持的 action：${action}` }
  } catch (error) {
    return { success: false, error: error?.message || String(error) }
  }
}
