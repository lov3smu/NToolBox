import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/main/utils/path', () => ({
  getDataDir: () => globalThis.__auditDataDir
}))
vi.mock('../src/main/utils/index.js', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
}))

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-mcp-audit-'))
globalThis.__auditDataDir = tempRoot

const { recordMcpToolCall, getMcpAuditLog, clearMcpAuditLog } =
  await import('../src/main/services/extensions/mcpAudit.js')

afterAll(() => {
  fs.rmSync(tempRoot, { recursive: true, force: true })
})

beforeEach(async () => {
  globalThis.__auditDataDir = fs.mkdtempSync(path.join(tempRoot, 'data-'))
  await clearMcpAuditLog()
})

function auditFile() {
  return path.join(globalThis.__auditDataDir, 'mcp', 'audit.jsonl')
}

async function waitForFile(file, minLines = 1) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (fs.existsSync(file)) {
      const lines = fs
        .readFileSync(file, 'utf8')
        .split('\n')
        .filter((line) => line.trim()).length
      if (lines >= minLines) return
    }
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error('审计文件未写入')
}

describe('MCP 审计日志', () => {
  it('只记录参数键名并默认标记成功', () => {
    recordMcpToolCall({
      server: 'github',
      tool: 'create_issue',
      durationMs: 12.6,
      args: { title: 'secret title', body: 'secret body' }
    })

    const [entry] = getMcpAuditLog()
    expect(entry.server).toBe('github')
    expect(entry.tool).toBe('create_issue')
    expect(entry.status).toBe('ok')
    expect(entry.durationMs).toBe(13)
    expect(entry.args).toEqual(['title', 'body'])
    expect(entry.error).toBe('')
    expect(JSON.stringify(entry)).not.toContain('secret')
  })

  it('限制参数键数量并截断错误信息', () => {
    const args = Object.fromEntries(Array.from({ length: 25 }, (_, index) => [`key${index}`, index]))
    recordMcpToolCall({
      server: 'files',
      tool: 'search',
      status: 'error',
      durationMs: -5,
      args,
      error: 'e'.repeat(300)
    })

    const [entry] = getMcpAuditLog()
    expect(entry.status).toBe('error')
    expect(entry.durationMs).toBe(0)
    expect(entry.args).toHaveLength(20)
    expect(entry.error).toHaveLength(200)
  })

  it('拒绝缺少服务名或工具名的调用，非对象参数记为空列表', () => {
    recordMcpToolCall({ tool: 'lonely' })
    recordMcpToolCall({ server: 'github' })
    recordMcpToolCall({ server: 'github', tool: 'list', args: ['not', 'an', 'object'] })
    recordMcpToolCall({})

    const entries = getMcpAuditLog()
    expect(entries).toHaveLength(1)
    expect(entries[0].args).toEqual([])
  })

  it('按时间倒序返回并收敛 limit', () => {
    recordMcpToolCall({ server: 'a', tool: 'first' })
    recordMcpToolCall({ server: 'a', tool: 'second' })
    recordMcpToolCall({ server: 'a', tool: 'third' })

    expect(getMcpAuditLog().map((entry) => entry.tool)).toEqual(['third', 'second', 'first'])
    expect(getMcpAuditLog({ limit: 0 })).toHaveLength(1)
    expect(getMcpAuditLog({ limit: 2 }).map((entry) => entry.tool)).toEqual(['third', 'second'])
    expect(getMcpAuditLog({ limit: Number.NaN })).toHaveLength(3)
    expect(getMcpAuditLog({ limit: 9999 })).toHaveLength(3)
  })

  it('持久化文件为 0600 权限并在新实例中按倒序加载', async () => {
    recordMcpToolCall({ server: 'github', tool: 'first' })
    recordMcpToolCall({ server: 'github', tool: 'second' })
    await waitForFile(auditFile(), 2)
    if (process.platform !== 'win32') {
      expect(fs.statSync(auditFile()).mode & 0o777).toBe(0o600)
    }

    vi.resetModules()
    const reloaded = await import('../src/main/services/extensions/mcpAudit.js')
    expect(reloaded.getMcpAuditLog().map((entry) => entry.tool)).toEqual(['second', 'first'])
  })

  it('加载时跳过损坏行，超过上限时截断到 500 条', () => {
    const lines = []
    for (let index = 0; index < 510; index += 1) {
      lines.push(
        JSON.stringify({
          time: new Date(2026, 0, 1, 0, 0, index % 60).toISOString(),
          server: 'github',
          tool: `tool-${index}`,
          status: 'ok',
          durationMs: 1,
          args: [],
          error: ''
        })
      )
    }
    lines.splice(5, 0, '{broken json')
    fs.mkdirSync(path.dirname(auditFile()), { recursive: true })
    fs.writeFileSync(auditFile(), `${lines.join('\n')}\n`)

    vi.resetModules()
    return import('../src/main/services/extensions/mcpAudit.js').then((reloaded) => {
      const entries = reloaded.getMcpAuditLog({ limit: 500 })
      expect(entries).toHaveLength(500)
      expect(entries[0].tool).toBe('tool-509')
      expect(entries.every((entry) => entry.server === 'github')).toBe(true)
    })
  })

  it('清空日志同时重置缓存与文件内容', async () => {
    recordMcpToolCall({ server: 'a', tool: 'one' })
    await waitForFile(auditFile())
    const result = await clearMcpAuditLog()
    expect(result).toEqual({ success: true })
    expect(getMcpAuditLog()).toEqual([])
    expect(fs.readFileSync(auditFile(), 'utf8')).toBe('')
  })
})
