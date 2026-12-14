import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { runOneShotAi } from '../ai/inline'
import {
  checkoutGitBranchForWorkbench,
  commitGit,
  createGitBranchForWorkbench,
  generateGitCommitMessage,
  getGitDiff,
  getGitLog,
  getGitStatus,
  listGitBranchesForWorkbench,
  showGitCommit,
  stageGitFiles,
  unstageGitFiles
} from './index'

vi.mock('../ai/inline', () => ({ runOneShotAi: vi.fn() }))

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Tester',
      GIT_AUTHOR_EMAIL: 'tester@example.com',
      GIT_COMMITTER_NAME: 'Tester',
      GIT_COMMITTER_EMAIL: 'tester@example.com'
    }
  })

describe('git workbench service', () => {
  const repos: string[] = []
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-git-outside-'))

  function newRepo() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-git-spec-'))
    repos.push(dir)
    git(dir, 'init', '-q', '-b', 'main')
    git(dir, 'config', 'user.name', 'Tester')
    git(dir, 'config', 'user.email', 'tester@example.com')
    return dir
  }

  afterAll(() => {
    for (const dir of repos) fs.rmSync(dir, { recursive: true, force: true })
    fs.rmSync(outside, { recursive: true, force: true })
  })

  beforeEach(() => {
    vi.mocked(runOneShotAi).mockReset()
  })

  it('rejects missing paths and non-repositories', async () => {
    const repo = newRepo()
    expect((await getGitStatus('')).success).toBe(false)
    expect((await getGitStatus(path.join(repo, 'missing'))).error).toContain('不存在')
    expect((await getGitStatus(path.join(outside, 'not-a-file.ts'))).error).toContain('不存在')
    expect((await getGitStatus(outside)).error).toContain('不是 Git 仓库')
  })

  it('initializes a repository and reports status, staging and diffs', async () => {
    const repo = newRepo()
    fs.writeFileSync(path.join(repo, 'app.txt'), 'hello\n')
    fs.mkdirSync(path.join(repo, 'src'))
    fs.writeFileSync(path.join(repo, 'src', 'index.ts'), 'export const a = 1\n')

    const initial = await getGitStatus(repo)
    expect(initial.success).toBe(true)
    expect(initial.current).toBe('main')
    expect(initial.untrackedCount).toBe(2)
    expect(initial.unstagedCount).toBe(0)

    const untrackedDiff = await getGitDiff({ path: repo, file: 'app.txt' })
    expect(untrackedDiff.success).toBe(true)
    expect(untrackedDiff.diff).toContain('+hello')

    expect((await stageGitFiles({ path: repo, files: ['app.txt'] })).success).toBe(true)
    const staged = await getGitStatus(repo)
    expect(staged.stagedCount).toBe(1)
    expect(staged.untrackedCount).toBe(1)

    fs.writeFileSync(path.join(repo, 'app.txt'), 'hello\nworld\n')
    const modified = await getGitStatus(repo)
    expect(modified.stagedCount).toBe(1)
    expect(modified.unstagedCount).toBe(1)

    const stagedDiff = await getGitDiff({ path: repo, staged: true, file: 'app.txt' })
    expect(stagedDiff.diff).toContain('+hello')
    const workDiff = await getGitDiff({ path: repo, file: 'app.txt' })
    expect(workDiff.diff).toContain('+world')

    expect((await unstageGitFiles({ path: repo, all: true })).success).toBe(true)
    const unstaged = await getGitStatus(repo)
    expect(unstaged.stagedCount).toBe(0)

    expect((await stageGitFiles({ path: repo, all: true })).success).toBe(true)
    const commit = await commitGit({ path: repo, message: 'feat: initial commit' })
    expect(commit.success).toBe(true)
    expect(commit.hash).toBeTruthy()

    const clean = await getGitStatus(repo)
    expect(clean.files).toHaveLength(0)
    const log = await getGitLog({ path: repo, limit: 5 })
    expect(log.commits).toHaveLength(1)
    expect(log.commits[0].subject).toBe('feat: initial commit')
    const detail = await showGitCommit({ path: repo, hash: log.commits[0].hash })
    expect(detail.success).toBe(true)
    expect(detail.commit.author).toBe('Tester')
    expect(detail.diff).toContain('+hello')
  })

  it('guards file paths, commit messages and branch operations', async () => {
    const repo = newRepo()
    fs.writeFileSync(path.join(repo, 'base.txt'), 'base\n')
    await stageGitFiles({ path: repo, all: true })
    expect((await commitGit({ path: repo, message: 'chore: base' })).success).toBe(true)

    const traversal = await stageGitFiles({ path: repo, files: ['../escape.txt'] })
    expect(traversal.success).toBe(false)
    expect(traversal.error).toContain('超出仓库范围')
    expect((await getGitDiff({ path: repo, file: '/etc/passwd' })).success).toBe(false)
    expect((await stageGitFiles({ path: repo, files: ['-A'] })).success).toBe(false)
    expect((await stageGitFiles({ path: repo, files: [] })).success).toBe(false)
    expect((await commitGit({ path: repo, message: '   ' })).success).toBe(false)
    expect((await commitGit({ path: repo, message: 'nothing' })).error).toContain('暂存区没有')
    expect((await showGitCommit({ path: repo, hash: '--all' })).success).toBe(false)

    const branches = await listGitBranchesForWorkbench(repo)
    expect(branches.success).toBe(true)
    expect(branches.branches.find((item) => item.name === 'main').current).toBe(true)

    expect((await createGitBranchForWorkbench(repo, 'feature/demo')).success).toBe(true)
    expect((await createGitBranchForWorkbench(repo, 'feature/demo')).error).toContain('已存在')
    expect((await createGitBranchForWorkbench(repo, '-bad')).success).toBe(false)
    expect((await createGitBranchForWorkbench(repo, 'bad branch')).success).toBe(false)
    expect((await checkoutGitBranchForWorkbench(repo, 'missing')).error).toContain('不存在')

    fs.writeFileSync(path.join(repo, 'dirty.txt'), 'dirty\n')
    const dirty = await checkoutGitBranchForWorkbench(repo, 'main')
    expect(dirty.success).toBe(false)
    expect(dirty.code).toBe('dirty')
    fs.rmSync(path.join(repo, 'dirty.txt'))
    expect((await checkoutGitBranchForWorkbench(repo, 'main')).success).toBe(true)
  })

  it('generates and cleans AI commit messages from the staged diff', async () => {
    const repo = newRepo()
    expect((await generateGitCommitMessage({ path: repo })).error).toContain('暂存区为空')

    fs.writeFileSync(path.join(repo, 'app.txt'), 'hello again\n')
    await stageGitFiles({ path: repo, all: true })
    vi.mocked(runOneShotAi).mockResolvedValueOnce({
      success: true,
      content: '```\nfix(app): handle empty state\n```',
      model: 'mock'
    } as any)
    const generated = await generateGitCommitMessage({ path: repo, style: 'conventional', scope: 'app' })
    expect(generated).toMatchObject({ success: true, message: 'fix(app): handle empty state', model: 'mock' })
    const [request] = vi.mocked(runOneShotAi).mock.calls[0]
    expect(request.messages[1].content).toContain('+hello again')
    expect(request.messages[1].content).toContain('作用域：app')

    vi.mocked(runOneShotAi).mockResolvedValueOnce({ success: false, error: 'AI 不可用' } as any)
    expect((await generateGitCommitMessage({ path: repo })).error).toBe('AI 不可用')
    vi.mocked(runOneShotAi).mockResolvedValueOnce({ success: true, content: '   ' } as any)
    expect((await generateGitCommitMessage({ path: repo })).error).toContain('未返回')
  })
})
