import path from 'node:path'
import fs from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { isPathWithinBase } from '../../utils/sanitize'
import { getConfig } from '../config'
import { openFile, openFolder } from '../fileOpener'

const execFileAsync = promisify(execFile)
const GIT_TIMEOUT = 5000
const GIT_MAX_BUFFER = 1024 * 1024

async function runGitCommand(cwd, args, timeout = GIT_TIMEOUT) {
  try {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd,
      timeout,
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

async function runGit(cwd, args) {
  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd,
      timeout: GIT_TIMEOUT,
      maxBuffer: GIT_MAX_BUFFER,
      windowsHide: true
    })
    return stdout
  } catch {
    return ''
  }
}

function normalizeBranchName(value) {
  const branch = String(value || '').trim()
  if (!branch || branch.startsWith('-')) return ''
  const invalid = ['~', '^', ':', '?', '*', '[', ']', '\\']
  if ([...branch].some((ch) => invalid.includes(ch))) return ''
  if (branch.includes('..') || branch.includes('@{') || branch.endsWith('.') || branch.endsWith('/')) return ''
  return branch
}

async function resolveWorkspaceRoot(input) {
  if (typeof input !== 'string' || !input.trim()) return { error: '未选择工作区' }
  const root = path.resolve(input.trim())
  try {
    const stat = await fs.promises.stat(root)
    if (!stat.isDirectory()) return { error: '工作区路径不是目录', root }
    return { root }
  } catch {
    return { error: '工作区目录不存在', root }
  }
}

export async function listGitBranches(input) {
  const resolved = await resolveWorkspaceRoot(input)
  if (resolved.error) return { success: false, error: resolved.error }
  const root = resolved.root

  const [refs, status, branchResult] = await Promise.all([
    runGitCommand(root, ['for-each-ref', '--format=%(refname:short)%00%(HEAD)', 'refs/heads']),
    runGitCommand(root, ['status', '--porcelain']),
    runGitCommand(root, ['rev-parse', '--abbrev-ref', 'HEAD'])
  ])
  if (!refs.ok) return { success: false, error: refs.error || '不是 Git 仓库' }
  if (!status.ok) return { success: false, error: status.error || '无法读取工作区状态' }

  const currentRaw = branchResult.ok ? branchResult.stdout.trim() : ''
  const current = currentRaw === 'HEAD' ? 'detached' : currentRaw
  const lines = status.stdout.replace(/\s+$/, '')
  const changes = lines ? lines.split('\n').filter(Boolean).length : 0
  const branches = refs.stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [name, head] = line.split('\0')
      return { name, current: head === '*' || (current !== 'detached' && name === current) }
    })
    .filter((item) => item.name)

  return { success: true, path: root, current, dirty: changes > 0, changes, branches }
}

export async function createGitBranch(input, branchInput) {
  const resolved = await resolveWorkspaceRoot(input)
  if (resolved.error) return { success: false, error: resolved.error }
  const root = resolved.root
  const branch = normalizeBranchName(branchInput)
  if (!branch) return { success: false, error: '分支名称无效' }

  const exists = await runGitCommand(root, ['rev-parse', '--verify', 'refs/heads/' + branch])
  if (exists.ok) return { success: false, error: '分支已存在' }

  const created = await runGitCommand(root, ['checkout', '-b', branch], 15000)
  if (!created.ok) return { success: false, error: created.stderr || created.error || '新建分支失败' }
  return { success: true, branch }
}

export async function checkoutGitBranch(input, branchInput) {
  const resolved = await resolveWorkspaceRoot(input)
  if (resolved.error) return { success: false, error: resolved.error }
  const root = resolved.root
  const branch = normalizeBranchName(branchInput)
  if (!branch) return { success: false, error: '分支名称无效' }

  const status = await runGitCommand(root, ['status', '--porcelain'])
  if (!status.ok) return { success: false, error: status.error || '无法读取工作区状态' }
  const dirtyLines = status.stdout.split('\n').filter(Boolean)
  if (dirtyLines.length > 0) {
    return {
      success: false,
      code: 'dirty',
      changes: dirtyLines.length,
      error: '工作区存在未提交改动，无法切换分支。请先提交或暂存后再试。'
    }
  }

  const exists = await runGitCommand(root, ['rev-parse', '--verify', 'refs/heads/' + branch])
  if (!exists.ok) return { success: false, error: '本地分支不存在' }

  const checkout = await runGitCommand(root, ['checkout', branch], 15000)
  if (!checkout.ok) return { success: false, error: checkout.stderr || checkout.error || '切换分支失败' }
  return { success: true, branch }
}

async function readGitInfo(root) {
  const topLevel = (await runGit(root, ['rev-parse', '--show-toplevel'])).trim()
  if (!topLevel) return null

  const [branchOutput, statusOutput, lastCommitOutput, trackingOutput, gitDirOutput, commonDirOutput] =
    await Promise.all([
      runGit(root, ['rev-parse', '--abbrev-ref', 'HEAD']),
      runGit(root, ['status', '--porcelain']),
      runGit(root, ['log', '-1', '--format=%s%x00%ct']),
      runGit(root, ['rev-list', '--left-right', '--count', '@{upstream}...HEAD']),
      runGit(root, ['rev-parse', '--git-dir']),
      runGit(root, ['rev-parse', '--git-common-dir'])
    ])
  const branch = branchOutput.trim()
  const status = statusOutput.replace(/\s+$/, '')
  const lastCommit = lastCommitOutput.trim()
  const tracking = trackingOutput.trim()
  const gitDir = gitDirOutput.trim()
  const commonGitDir = commonDirOutput.trim()
  const isWorktree = Boolean(gitDir && commonGitDir && path.resolve(root, gitDir) !== path.resolve(root, commonGitDir))

  const lines = status ? status.split('\n').filter(Boolean) : []
  const untracked = lines.filter((line) => line.startsWith('??')).length
  const staged = lines.filter((line) => /^[MADRC]/.test(line)).length
  const unstaged = lines.filter((line) => /^.[MADRC]/.test(line)).length

  let ahead = 0
  let behind = 0
  if (tracking) {
    const [left, right] = tracking.split(/\s+/).map((value) => Number(value) || 0)
    behind = left
    ahead = right
  }

  const [subject = '', timestamp = ''] = lastCommit.split('\u0000')
  return {
    isGit: true,
    isWorktree,
    gitDir,
    commonGitDir,
    repositoryRoot: topLevel,
    branch: branch === 'HEAD' ? 'detached' : branch,
    changes: lines.length,
    staged,
    unstaged,
    untracked,
    ahead,
    behind,
    lastCommit: subject ? { subject, time: Number(timestamp) ? Number(timestamp) * 1000 : null } : null
  }
}

export async function getWorkspaceInfo(input) {
  if (typeof input !== 'string' || !input.trim()) {
    return { success: false, error: '未选择工作区' }
  }

  const root = path.resolve(input.trim())
  let stat

  try {
    stat = await fs.promises.stat(root)
  } catch {
    return { success: false, error: '工作区目录不存在', path: root }
  }

  if (!stat.isDirectory()) {
    return { success: false, error: '工作区路径不是目录', path: root }
  }

  const git = await readGitInfo(root)

  return {
    success: true,
    path: root,
    name: path.basename(root) || root,
    updatedAt: stat.mtimeMs,
    isGit: Boolean(git),
    ...(git || {
      isWorktree: false,
      gitDir: '',
      commonGitDir: '',
      repositoryRoot: '',
      branch: '',
      changes: 0,
      staged: 0,
      unstaged: 0,
      untracked: 0,
      ahead: 0,
      behind: 0,
      lastCommit: null
    })
  }
}

export async function openWorkspaceItem(rootPath, targetPath) {
  if (typeof rootPath !== 'string' || typeof targetPath !== 'string') {
    return { success: false, error: '路径参数无效' }
  }

  const root = path.resolve(rootPath)
  const target = path.isAbsolute(targetPath) ? path.normalize(targetPath) : path.resolve(root, targetPath)

  if (!isPathWithinBase(target, root)) {
    return { success: false, error: '目标不在工作区内' }
  }

  let stat
  try {
    stat = await fs.promises.stat(target)
  } catch {
    return { success: false, error: '目标不存在' }
  }

  const opened = stat.isDirectory()
    ? await openFolder(target)
    : await openFile(target, getConfig().sql_generator.text_edit_app)
  return { success: Boolean(opened), error: opened ? '' : '无法打开目标' }
}
