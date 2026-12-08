import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import handler from './handler'

let root = ''
afterEach(() => {
  if (root) fs.rmSync(root, { recursive: true, force: true })
  root = ''
})

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true })
}

function makeRepo() {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-worktree-'))
  git(root, ['init', '-q'])
  git(root, ['config', 'user.name', 'NToolBox Test'])
  git(root, ['config', 'user.email', 'test@example.com'])
  fs.writeFileSync(path.join(root, 'README.md'), '# test\n')
  git(root, ['add', 'README.md'])
  git(root, ['commit', '-q', '-m', 'init'])
  return { workspacePath: root }
}

describe('git-worktree skill', () => {
  it('lists, creates and removes an isolated worktree', async () => {
    const context = makeRepo()
    const list = await handler({ action: 'list' }, context)
    expect(list.success).toBe(true)
    expect(list.metadata.worktrees.length).toBeGreaterThan(0)

    const target = path.join(path.dirname(root), 'ntb-worktree-feature')
    const created = await handler({ action: 'create', worktree_path: target, branch: 'feature/test' }, context)
    expect(created.success).toBe(true)
    expect(fs.existsSync(path.join(target, 'README.md'))).toBe(true)

    const removed = await handler({ action: 'remove', worktree_path: target }, context)
    expect(removed.success).toBe(true)
    expect(fs.existsSync(target)).toBe(false)
  })
})
