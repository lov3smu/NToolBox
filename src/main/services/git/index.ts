import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { isPathWithinBase } from '../../utils/sanitize'
import { runOneShotAi } from '../ai/inline'

const execFileAsync = promisify(execFile)
const GIT_TIMEOUT = 20000
const GIT_MAX_BUFFER = 4 * 1024 * 1024
const MAX_DIFF_CHARS = 300000
const MAX_PROMPT_DIFF = 12000
const MAX_FILES = 200
const MAX_COMMIT_MESSAGE = 5000
const MAX_UNTRACKED_BYTES = 200 * 1024

function normalizeBranchName(value) {
  const branch = String(value || '').trim()
  if (!branch || branch.startsWith('-')) return ''
  const invalid = ['~', '^', ':', '?', '*', '[', ']', '\\', ' ']
  if ([...branch].some((ch) => invalid.includes(ch))) return ''
  if (branch.includes('..') || branch.includes('@{') || branch.endsWith('.') || branch.endsWith('/')) return ''
  return branch
}

async function runGit(cwd, args) {
  try {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd,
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
      code: error?.code,
      error: String(error?.message || error)
    }
  }
}

function cleanGitError(result, fallback) {
  const text = String(result?.stderr || result?.error || '').trim()
  return text || fallback
}

async function resolveRepo(input) {
  const raw = typeof input === 'string' ? input.trim() : ''
  if (!raw) return { ok: false, error: '未选择 Git 仓库目录' }
  const workspace = path.resolve(raw)
  let stat
  try {
    stat = await fs.promises.stat(workspace)
  } catch {
    return { ok: false, error: '工作区目录不存在' }
  }
  if (!stat.isDirectory()) return { ok: false, error: '工作区路径不是目录' }
  const top = await runGit(workspace, ['rev-parse', '--show-toplevel'])
  if (!top.ok) return { ok: false, error: '当前目录不是 Git 仓库' }
  const root = path.resolve(top.stdout.trim())
  if (!isPathWithinBase(workspace, root)) return { ok: false, error: 'Git 仓库路径无效' }
  return { ok: true, root, workspace }
}

function normalizeRelPath(root, input) {
  if (typeof input !== 'string') return null
  const raw = input.trim().replace(/\0/g, '')
  if (!raw || raw.startsWith('-') || path.isAbsolute(raw)) return null
  const target = path.resolve(root, raw)
  if (!isPathWithinBase(target, root)) return null
  const rel = path.relative(root, target)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null
  return { abs: target, rel }
}

function normalizePathList(root, files) {
  if (!Array.isArray(files)) return { ok: false, error: '缺少文件列表' }
  if (files.length === 0) return { ok: false, error: '请选择至少一个文件' }
  if (files.length > MAX_FILES) return { ok: false, error: `一次最多操作 ${MAX_FILES} 个文件` }
  const seen = new Set<string>()
  const rels: string[] = []
  for (const item of files) {
    const normalized = normalizeRelPath(root, item)
    if (!normalized) return { ok: false, error: '文件路径无效或超出仓库范围' }
    if (seen.has(normalized.rel)) continue
    seen.add(normalized.rel)
    rels.push(normalized.rel)
  }
  return { ok: true, rels }
}

function parseStatus(stdout) {
  const files: any[] = []
  const records = String(stdout || '').split('\0')
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index]
    if (!record || record.length < 3) continue
    const indexStatus = record[0]
    const worktreeStatus = record[1]
    const filePath = record.slice(3)
    if (indexStatus === 'R' || indexStatus === 'C') index += 1
    const staged = indexStatus !== ' ' && indexStatus !== '?'
    const untracked = indexStatus === '?' && worktreeStatus === '?'
    const code = `${indexStatus}${worktreeStatus}`
    files.push({
      path: filePath,
      index: indexStatus,
      workingTree: worktreeStatus,
      staged,
      untracked,
      code: code.trim() || '??'
    })
  }
  return files
}

export async function getGitStatus(input) {
  const repo = await resolveRepo(input)
  if (!repo.ok) return { success: false, error: repo.error }
  const root = repo.root
  const [status, branch, symbolic] = await Promise.all([
    runGit(root, ['status', '--porcelain=v1', '-z', '--untracked-files=all']),
    runGit(root, ['rev-parse', '--abbrev-ref', 'HEAD']),
    runGit(root, ['symbolic-ref', '--short', '-q', 'HEAD'])
  ])
  if (!status.ok) return { success: false, error: cleanGitError(status, '无法读取 Git 状态') }
  const files = parseStatus(status.stdout)
  const branchRaw = branch.ok ? branch.stdout.trim() : ''
  const symbolicName = symbolic.ok ? symbolic.stdout.trim() : ''
  const current =
    symbolicName && (!branch.ok || branchRaw === 'HEAD')
      ? symbolicName
      : branchRaw === 'HEAD'
        ? 'detached'
        : branchRaw || 'HEAD'
  const stagedCount = files.filter((file) => file.staged).length
  const unstagedCount = files.filter((file) => !file.untracked && file.workingTree !== ' ').length
  const untrackedCount = files.filter((file) => file.untracked).length
  return {
    success: true,
    path: root,
    current,
    detached: current === 'detached',
    files,
    stagedCount,
    unstagedCount,
    untrackedCount
  }
}

async function readUntrackedDiff(root, rel) {
  const normalized = normalizeRelPath(root, rel)
  if (!normalized) return { ok: false, error: '文件路径无效或超出仓库范围' }
  let stat
  try {
    stat = await fs.promises.stat(normalized.abs)
  } catch {
    return { ok: false, error: '文件不存在' }
  }
  if (!stat.isFile()) return { ok: false, error: '仅支持查看文本文件差异' }
  if (stat.size > MAX_UNTRACKED_BYTES) return { ok: false, error: '未跟踪文件过大，无法预览差异' }
  const buffer = await fs.promises.readFile(normalized.abs)
  if (buffer.includes(0)) return { ok: true, diff: `--- /dev/null\n+++ b/${rel}\n(二进制文件)` }
  const text = buffer.toString('utf8')
  const lines = text.split(/\r?\n/)
  const body = lines.map((line) => `+${line}`).join('\n')
  return { ok: true, diff: `--- /dev/null\n+++ b/${rel}\n@@ -0,0 +1,${lines.length} @@\n${body}` }
}

export async function getGitDiff(input: any = {}) {
  const repo = await resolveRepo(input?.path)
  if (!repo.ok) return { success: false, error: repo.error }
  const root = repo.root
  const staged = Boolean(input?.staged)
  const fileRaw = typeof input?.file === 'string' ? input.file.trim() : ''
  let rel = ''
  let abs = ''
  if (fileRaw) {
    const normalized = normalizeRelPath(root, fileRaw)
    if (!normalized) return { success: false, error: '文件路径无效或超出仓库范围' }
    rel = normalized.rel
    abs = normalized.abs
  }
  if (fileRaw && !staged) {
    try {
      const tracked = await runGit(root, ['ls-files', '--error-unmatch', '--', rel])
      if (!tracked.ok) {
        const untracked = await readUntrackedDiff(root, rel)
        if (!untracked.ok) return { success: false, error: untracked.error }
        return {
          success: true,
          diff: untracked.diff.slice(0, MAX_DIFF_CHARS),
          truncated: untracked.diff.length > MAX_DIFF_CHARS
        }
      }
    } catch {
      // fall through to regular git diff
    }
  }
  const args = ['diff', '--no-color', '--no-ext-diff']
  if (staged) args.push('--cached')
  if (rel) args.push('--', rel)
  const result = await runGit(root, args)
  if (!result.ok) return { success: false, error: cleanGitError(result, '读取差异失败') }
  const diff = result.stdout || ''
  return {
    success: true,
    diff: diff.slice(0, MAX_DIFF_CHARS),
    truncated: diff.length > MAX_DIFF_CHARS,
    staged,
    file: rel,
    ...(abs ? { exists: fs.existsSync(abs) } : {})
  }
}

export async function stageGitFiles(input: any = {}) {
  const repo = await resolveRepo(input?.path)
  if (!repo.ok) return { success: false, error: repo.error }
  const root = repo.root
  if (input?.all === true) {
    const result = await runGit(root, ['add', '-A', '--', '.'])
    if (!result.ok) return { success: false, error: cleanGitError(result, '暂存全部改动失败') }
    return { success: true }
  }
  const normalized = normalizePathList(root, input?.files)
  if (!normalized.ok) return { success: false, error: normalized.error }
  const result = await runGit(root, ['add', '--', ...normalized.rels])
  if (!result.ok) return { success: false, error: cleanGitError(result, '暂存文件失败') }
  return { success: true, files: normalized.rels }
}

export async function unstageGitFiles(input: any = {}) {
  const repo = await resolveRepo(input?.path)
  if (!repo.ok) return { success: false, error: repo.error }
  const root = repo.root
  let rels: string[]
  if (input?.all === true) {
    rels = ['.']
  } else {
    const normalized = normalizePathList(root, input?.files)
    if (!normalized.ok) return { success: false, error: normalized.error }
    rels = normalized.rels
  }
  const head = await runGit(root, ['rev-parse', '--verify', 'HEAD'])
  let result
  if (head.ok) {
    result = await runGit(root, ['reset', '-q', 'HEAD', '--', ...rels])
  } else {
    result = await runGit(root, ['rm', '-r', '--cached', '--quiet', '-f', '--', ...rels])
  }
  if (!result.ok) return { success: false, error: cleanGitError(result, '取消暂存失败') }
  return { success: true }
}

export async function commitGit(input: any = {}) {
  const repo = await resolveRepo(input?.path)
  if (!repo.ok) return { success: false, error: repo.error }
  const root = repo.root
  const message = typeof input?.message === 'string' ? input.message.trim() : ''
  if (!message) return { success: false, error: '请填写提交信息' }
  if (message.length > MAX_COMMIT_MESSAGE) return { success: false, error: '提交信息过长' }
  const staged = await runGit(root, ['diff', '--cached', '--name-only'])
  if (!staged.ok) return { success: false, error: cleanGitError(staged, '读取暂存区失败') }
  if (!staged.stdout.trim()) return { success: false, error: '暂存区没有可提交的改动' }
  const result = await runGit(root, ['commit', '-m', message])
  if (!result.ok) return { success: false, error: cleanGitError(result, '提交失败') }
  const head = await runGit(root, ['rev-parse', '--short', 'HEAD'])
  return {
    success: true,
    hash: head.ok ? head.stdout.trim() : '',
    output: `${result.stdout || ''}${result.stderr || ''}`.trim().slice(0, 4000)
  }
}

export async function listGitBranchesForWorkbench(input) {
  const repo = await resolveRepo(input)
  if (!repo.ok) return { success: false, error: repo.error }
  const root = repo.root
  const [refs, current] = await Promise.all([
    runGit(root, ['for-each-ref', '--format=%(refname:short)%00%(HEAD)', 'refs/heads']),
    runGit(root, ['rev-parse', '--abbrev-ref', 'HEAD'])
  ])
  if (!refs.ok) return { success: false, error: cleanGitError(refs, '读取分支失败') }
  const currentRaw = current.ok ? current.stdout.trim() : ''
  const currentName = currentRaw === 'HEAD' ? 'detached' : currentRaw
  const branches = refs.stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [name, head] = line.split('\0')
      return { name, current: head === '*' || (currentName !== 'detached' && name === currentName) }
    })
    .filter((item) => item.name)
  return { success: true, path: root, current: currentName, branches }
}

export async function createGitBranchForWorkbench(input, branchInput) {
  const repo = await resolveRepo(input)
  if (!repo.ok) return { success: false, error: repo.error }
  const root = repo.root
  const branch = normalizeBranchName(branchInput)
  if (!branch) return { success: false, error: '分支名称无效' }
  const exists = await runGit(root, ['rev-parse', '--verify', `refs/heads/${branch}`])
  if (exists.ok) return { success: false, error: '分支已存在' }
  const created = await runGit(root, ['checkout', '-b', branch])
  if (!created.ok) return { success: false, error: cleanGitError(created, '新建分支失败') }
  return { success: true, branch }
}

export async function checkoutGitBranchForWorkbench(input, branchInput) {
  const repo = await resolveRepo(input)
  if (!repo.ok) return { success: false, error: repo.error }
  const root = repo.root
  const branch = normalizeBranchName(branchInput)
  if (!branch) return { success: false, error: '分支名称无效' }
  const status = await runGit(root, ['status', '--porcelain'])
  if (!status.ok) return { success: false, error: cleanGitError(status, '无法读取工作区状态') }
  if (status.stdout.trim()) {
    return { success: false, code: 'dirty', error: '工作区存在未提交改动，无法切换分支。请先提交或暂存后再试。' }
  }
  const exists = await runGit(root, ['rev-parse', '--verify', `refs/heads/${branch}`])
  if (!exists.ok) return { success: false, error: '本地分支不存在' }
  const checkout = await runGit(root, ['checkout', branch])
  if (!checkout.ok) return { success: false, error: cleanGitError(checkout, '切换分支失败') }
  return { success: true, branch }
}

export async function getGitLog(input: any = {}) {
  const repo = await resolveRepo(input?.path)
  if (!repo.ok) return { success: false, error: repo.error }
  const root = repo.root
  const limit = Math.min(100, Math.max(1, Math.floor(Number(input?.limit) || 30)))
  const result = await runGit(root, [
    'log',
    `-n`,
    String(limit),
    '--decorate=short',
    '--format=%x1e%H%x00%h%x00%an%x00%at%x00%s%x00%D'
  ])
  if (!result.ok) {
    if (String(result.stderr || '').includes('does not have any commits')) {
      return { success: true, commits: [] }
    }
    return { success: false, error: cleanGitError(result, '读取提交历史失败') }
  }
  const commits = result.stdout
    .split('\x1e')
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => {
      const [hash, shortHash, author, timestamp, subject, refs] = chunk.split('\0')
      return {
        hash,
        shortHash,
        author,
        timestamp: Number(timestamp) * 1000 || 0,
        subject,
        refs: (refs || '')
          .split(',')
          .map((item) => item.trim())
          .filter((item) => item && !item.startsWith('HEAD ->') && item !== 'HEAD')
      }
    })
  return { success: true, commits }
}

export async function showGitCommit(input: any = {}) {
  const repo = await resolveRepo(input?.path)
  if (!repo.ok) return { success: false, error: repo.error }
  const root = repo.root
  const hash = typeof input?.hash === 'string' ? input.hash.trim() : ''
  if (!/^[0-9a-f]{4,40}$/i.test(hash)) return { success: false, error: '提交哈希无效' }
  const meta = await runGit(root, ['show', '-s', '--format=%H%x00%h%x00%an%x00%ae%x00%at%x00%s%x00%b', hash])
  if (!meta.ok) return { success: false, error: cleanGitError(meta, '读取提交详情失败') }
  const [fullHash, shortHash, author, email, timestamp, subject, ...bodyParts] = meta.stdout.split('\0')
  const diff = await runGit(root, ['show', '--no-color', '--no-ext-diff', '--format=', '--patch', hash])
  if (!diff.ok) return { success: false, error: cleanGitError(diff, '读取提交差异失败') }
  const text = diff.stdout || ''
  return {
    success: true,
    commit: {
      hash: fullHash,
      shortHash,
      author,
      email,
      timestamp: Number(timestamp) * 1000 || 0,
      subject,
      body: bodyParts.join('\0').trim()
    },
    diff: text.slice(0, MAX_DIFF_CHARS),
    truncated: text.length > MAX_DIFF_CHARS
  }
}

export async function generateGitCommitMessage(input: any = {}) {
  const repo = await resolveRepo(input?.path)
  if (!repo.ok) return { success: false, error: repo.error }
  const root = repo.root
  const style = input?.style === 'simple' ? 'simple' : 'conventional'
  const scope = typeof input?.scope === 'string' ? input.scope.trim().slice(0, 60) : ''
  const staged = await runGit(root, ['diff', '--cached', '--no-color', '--no-ext-diff'])
  if (!staged.ok) return { success: false, error: cleanGitError(staged, '读取暂存区差异失败') }
  const diff = staged.stdout || ''
  if (!diff.trim()) return { success: false, error: '暂存区为空，请先暂存要提交的改动' }
  const clipped = diff.length > MAX_PROMPT_DIFF ? `${diff.slice(0, MAX_PROMPT_DIFF)}\n…（差异已截断）` : diff
  const prompt = [
    '你是一名资深工程师，请根据代码变更生成一条高质量的 Git 提交信息。',
    '',
    '代码差异：',
    clipped,
    '',
    `作用域：${scope || '（未指定）'}`,
    `风格：${style}`,
    '',
    '要求：',
    '- conventional 风格使用 `type(scope): subject` 格式，type 从 feat、fix、refactor、perf、docs、test、build、chore 中选择',
    '- simple 风格使用一句话概括，不加前缀',
    '- 标题不超过 72 个字符，使用祈使语气，说明“为什么”而不只是“做了什么”',
    '- 如有必要，补充 1-3 条正文要点',
    '- 不要编造差异中不存在的改动',
    '- 最终只输出提交信息本身，不要额外解释'
  ].join('\n')
  const result: any = await runOneShotAi({
    messages: [
      { role: 'system', content: '你只输出一条可直接使用的 Git 提交信息，不添加解释或代码块标记。' },
      { role: 'user', content: prompt }
    ],
    maxTokens: 512,
    temperature: 0.2,
    source: 'git'
  })
  if (!result.success) return { success: false, error: result.error || '生成提交信息失败' }
  const message = String(result.content || '')
    .replace(/^```[a-z]*\s*/i, '')
    .replace(/```\s*$/, '')
    .trim()
    .slice(0, MAX_COMMIT_MESSAGE)
  if (!message) return { success: false, error: 'AI 未返回提交信息' }
  return { success: true, message, model: result.model || '' }
}
