import { describe, it, expect } from 'vitest'
import { classifyToolRisk, needsApproval, summarizeToolArgs } from './toolPolicy'
import { needsApprovalForPolicy } from '../../../shared/aiBehavior'

describe('classifyToolRisk', () => {
  it('classifies file reads as read', () => {
    expect(classifyToolRisk('file-ops', { action: 'read' }).level).toBe('read')
    expect(classifyToolRisk('file-ops', { action: 'search' }).level).toBe('read')
  })

  it('classifies file writes as write', () => {
    const result = classifyToolRisk('file-ops', { action: 'write' })
    expect(result.level).toBe('write')
    expect(result.key).toBe('file-ops:write')
    expect(needsApproval(result.level)).toBe(true)
    expect(classifyToolRisk('file-ops', { action: 'edit' }).level).toBe('write')
  })

  it('always treats run-command as destructive and summarizes the command line', () => {
    const result = classifyToolRisk('run-command', { command: 'npm', args: ['test', '--runInBand'] })
    expect(result.level).toBe('destructive')
    expect(result.key).toMatch(/^run-command:[0-9a-f]{12}$/)
    expect(result.key).not.toBe('run-command:*')
    expect(result.summary).toContain('npm test --runInBand')
    expect(result.summary).not.toContain('自动')

    const npx = classifyToolRisk('run-command', { command: 'npx', args: ['create-vite', 'app'] })
    expect(npx.level).toBe('destructive')
    expect(npx.summary).toContain('npm 包会自动获取')

    const tsc = classifyToolRisk('run-command', { command: 'tsc', args: ['--noEmit'] })
    expect(tsc.summary).toContain('缺失时会通过 npx 自动安装')
  })

  it('classifies delete and move as destructive', () => {
    expect(classifyToolRisk('file-ops', { action: 'delete' }).level).toBe('destructive')
    expect(classifyToolRisk('file-ops', { action: 'move' }).level).toBe('destructive')
  })

  it('classifies database reads and web access as read', () => {
    expect(classifyToolRisk('db-query', { action: 'execute', sql: 'SELECT 1' }).level).toBe('read')
    expect(classifyToolRisk('db-query', { action: 'list_tables' }).level).toBe('read')
    expect(classifyToolRisk('web-fetch', { url: 'https://example.com' }).level).toBe('read')
    expect(classifyToolRisk('toolbox', { action: 'codec' }).level).toBe('read')
    expect(classifyToolRisk('tool-search', { query: 'web' }).level).toBe('read')
  })

  it('classifies database writes and CTE writes as write with SQL-scoped keys', () => {
    const update = classifyToolRisk('db-query', { action: 'execute', sql: 'UPDATE users SET name = 1' })
    expect(update.level).toBe('write')
    expect(update.key).toMatch(/^db-query:execute:[0-9a-f]{12}$/)
    expect(
      classifyToolRisk('db-query', { action: 'execute', sql: 'WITH x AS (DELETE FROM users RETURNING id) SELECT 1' })
        .level
    ).toBe('write')
    expect(classifyToolRisk('db-query', { action: 'execute', sql: 'SELECT 1 /*! ; DROP TABLE users */' }).level).toBe(
      'write'
    )
  })

  it('classifies memory mutations as write and clear as destructive', () => {
    expect(classifyToolRisk('memory', { action: 'add' }).level).toBe('write')
    expect(classifyToolRisk('memory', { action: 'clear' }).level).toBe('destructive')
  })

  it('asks before unknown tools and known write tools', () => {
    const unknown = classifyToolRisk('market-skill', {})
    expect(unknown.level).toBe('write')
    expect(classifyToolRisk('sql-script', {}).level).toBe('write')
  })

  it('treats builtin query skills as read', () => {
    expect(classifyToolRisk('subagent', {}).level).toBe('read')
    expect(classifyToolRisk('knowledge-search', {}).level).toBe('read')
  })

  it('classifies sql template actions by side effect', () => {
    expect(classifyToolRisk('sql-script', { action: 'template', template_action: 'list' }).level).toBe('read')
    const generate = classifyToolRisk('sql-script', { action: 'template', template_action: 'generate' })
    expect(generate.level).toBe('read')
    expect(generate.key).toBe('sql-script:template:generate')
    const learn = classifyToolRisk('sql-script', { action: 'template', template_action: 'learn' })
    expect(learn.level).toBe('write')
    expect(learn.key).toBe('sql-script:template:learn')
  })

  it('classifies git worktree operations by action', () => {
    expect(classifyToolRisk('git-worktree', { action: 'list' }).level).toBe('read')
    expect(classifyToolRisk('git-worktree', { action: 'create' }).level).toBe('write')
    expect(classifyToolRisk('git-worktree', { action: 'remove' }).level).toBe('destructive')
  })

  it('treats every MCP tool as destructive and ignores server readOnly hints', () => {
    const result = classifyToolRisk('mcp__filesystem__write_file', {})
    expect(result.level).toBe('destructive')
    expect(result.key).toBe('mcp:filesystem:write_file')
    expect(result.summary).toContain('filesystem/write_file')
    expect(needsApproval(result.level)).toBe(true)

    const hintedRead = classifyToolRisk('mcp__filesystem__read_file', {}, { readOnlyHint: true, readOnly: true })
    expect(hintedRead.level).toBe('destructive')
    expect(hintedRead.key).toBe('mcp:filesystem:read_file')
    expect(hintedRead.summary).toContain('filesystem/read_file')
  })

  it('requires MCP approval under all and high-risk, and explicitly runs under auto', () => {
    const levels = ['read', 'write', 'destructive']
    const mcpResults = levels.map((scenario) => classifyToolRisk(`mcp__fixture__${scenario}`, {}))
    for (const result of mcpResults) {
      expect(result.level).toBe('destructive')
      expect(needsApproval(result.level)).toBe(true)
      expect(needsApprovalForPolicy(result.level, 'all')).toBe(true)
      expect(needsApprovalForPolicy(result.level, 'high-risk')).toBe(true)
      expect(needsApprovalForPolicy(result.level, 'auto')).toBe(false)
    }
    expect(new Set(mcpResults.map((result) => result.key))).toEqual(
      new Set(['mcp:fixture:read', 'mcp:fixture:write', 'mcp:fixture:destructive'])
    )
  })

  it('fails safe on malformed MCP tool names', () => {
    for (const name of ['mcp__', 'mcp__fixture', 'mcp__fixture__', 'mcp____']) {
      const result = classifyToolRisk(name, {})
      expect(result.level).toBe('destructive')
      expect(result.key.startsWith('mcp:')).toBe(true)
      expect(result.summary).toContain('MCP 工具')
    }
  })
})

describe('summarizeToolArgs', () => {
  it('summarizes batched file reads by count and paths', () => {
    expect(summarizeToolArgs('file-ops', { action: 'read', path: '.', paths: ['a.js', 'b.js', 'c.js', 'd.js'] })).toBe(
      'read · 4 个文件：a.js、b.js、c.js 等'
    )
  })

  it('keeps the single-path summary for regular file actions', () => {
    expect(summarizeToolArgs('file-ops', { action: 'edit', path: 'src/a.js' })).toBe('edit · src/a.js')
  })
})
