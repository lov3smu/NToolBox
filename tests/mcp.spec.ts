import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { getPath: () => path.join(process.cwd(), '.tmp-mcp-test') }
}))

vi.mock('../src/main/services/config', () => ({
  getConfig: () => ({ extensions: { mcp_servers: [] } })
}))

vi.mock('../src/main/utils/index', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

import {
  callMcpTool,
  clearMcpAuditLog,
  getMcpAuditLog,
  getMcpStatus,
  getMcpToolDefinitions,
  initMcp,
  isMcpToolName,
  resolveMcpEndpointUrl,
  stopMcp
} from '../src/main/services/extensions/mcp'
import { buildMcpToolName, normalizeMcpServers, parseMcpToolName, splitCommandLine } from '../src/shared/mcp'

const requireCjs = createRequire(import.meta.url)
const fixtureServer = path.join(__dirname, 'fixtures', 'mcpEchoServer.ts')
const crashServer = path.join(__dirname, 'fixtures', 'mcpCrashServer.ts')

function fixtureConfig(overrides = {}) {
  return {
    name: 'fixture',
    command: process.execPath,
    args: [fixtureServer],
    enabled: true,
    ...overrides
  }
}

afterEach(async () => {
  stopMcp()
  // 等待审计清空写入队列落盘后再删除目录，否则迟到的追加写入会留下文件导致 ENOTEMPTY
  await clearMcpAuditLog()
  fs.rmSync(path.join(process.cwd(), '.tmp-mcp-test', 'mcp'), { recursive: true, force: true })
})

describe('MCP 服务', () => {
  it('连接 stdio 服务并注册工具、执行工具调用', async () => {
    const status = await initMcp([fixtureConfig()])
    expect(status).toEqual([expect.objectContaining({ name: 'fixture', status: 'ready', toolCount: 2 })])

    const definitions = getMcpToolDefinitions()
    const echo = definitions.find((item) => item.function.name === 'mcp__fixture__echo')
    expect(echo?.function.parameters).toEqual(expect.objectContaining({ type: 'object', required: ['text'] }))

    const result: any = await callMcpTool('mcp__fixture__echo', { text: '你好' })
    expect(result).toEqual(expect.objectContaining({ success: true, content: 'echo:你好' }))

    const failed = await callMcpTool('mcp__fixture__fail', {})
    expect(failed.success).toBe(false)
    expect(failed.error).toBe('boom')

    const unknown = await callMcpTool('mcp__fixture__missing', {})
    expect(unknown.success).toBe(false)
  })

  it('工具调用写入调用审计并可清空', async () => {
    await initMcp([fixtureConfig()])
    await callMcpTool('mcp__fixture__echo', { text: 'audit' })
    await callMcpTool('mcp__fixture__fail', {})

    const entries = getMcpAuditLog()
    expect(entries).toHaveLength(2)
    expect(entries[0]).toEqual(
      expect.objectContaining({ server: 'fixture', tool: 'fail', status: 'error', error: 'boom' })
    )
    expect(entries[1]).toEqual(expect.objectContaining({ tool: 'echo', status: 'ok', args: ['text'] }))
    expect(typeof entries[0].durationMs).toBe('number')

    clearMcpAuditLog()
    expect(getMcpAuditLog()).toEqual([])
  })

  it('单个服务启动失败不影响其他服务', async () => {
    const status = await initMcp([
      fixtureConfig(),
      { name: 'broken', command: path.join(__dirname, 'fixtures', 'missing-command'), args: [] }
    ])

    expect(status.find((item) => item.name === 'fixture')).toEqual(
      expect.objectContaining({ status: 'ready', toolCount: 2 })
    )
    expect(status.find((item) => item.name === 'broken')).toEqual(expect.objectContaining({ status: 'error' }))
    expect(getMcpStatus()).toHaveLength(2)
  })

  it('启动退出时把 stderr 错误行带进状态信息', async () => {
    const status = await initMcp([{ name: 'crash', command: process.execPath, args: [crashServer] }])
    expect(status[0]).toEqual(expect.objectContaining({ status: 'error' }))
    expect(status[0].error).toContain('IMAP_SECURE')
  })

  it('启动命令不存在时提示安装并检查 PATH', async () => {
    const status = await initMcp([{ name: 'missing', command: 'ntb-definitely-missing-cmd', args: [] }])
    expect(status[0]).toEqual(expect.objectContaining({ status: 'error' }))
    expect(status[0].error).toContain('ntb-definitely-missing-cmd')
    expect(status[0].error).toContain('PATH')
  })

  it('禁用服务只出现在状态列表，不注册工具', async () => {
    const status = await initMcp([fixtureConfig({ enabled: false })])
    expect(status[0]).toEqual(expect.objectContaining({ status: 'disabled', toolCount: 0 }))
    expect(getMcpToolDefinitions()).toEqual([])
  })

  it('停止后清空状态与工具', async () => {
    await initMcp([fixtureConfig()])
    expect(getMcpToolDefinitions().length).toBe(2)
    stopMcp()
    expect(getMcpStatus()).toEqual([])
    expect(getMcpToolDefinitions()).toEqual([])
  })
})

describe('MCP 名称与配置规范化', () => {
  it('生成与解析工具名', () => {
    const name = buildMcpToolName('filesystem', 'read.file')
    expect(name).toBe('mcp__filesystem__read_file')
    expect(parseMcpToolName(name)).toEqual({ server: 'filesystem', tool: 'read_file' })
    expect(parseMcpToolName('file-ops')).toBeNull()
    expect(isMcpToolName(name)).toBe(true)
  })

  it('SSE endpoint 只接受与连接同源的地址', () => {
    expect(resolveMcpEndpointUrl('/messages?id=1', 'https://mcp.example.com/sse')).toBe(
      'https://mcp.example.com/messages?id=1'
    )
    expect(resolveMcpEndpointUrl('https://mcp.example.com/messages', 'https://mcp.example.com/sse')).toBe(
      'https://mcp.example.com/messages'
    )
    expect(resolveMcpEndpointUrl('https://evil.example/messages', 'https://mcp.example.com/sse')).toBe('')
    expect(resolveMcpEndpointUrl('//evil.example/messages', 'https://mcp.example.com/sse')).toBe('')
    expect(resolveMcpEndpointUrl('ftp://mcp.example.com/messages', 'https://mcp.example.com/sse')).toBe('')
  })

  it('整行命令自动拆分为命令与参数', () => {
    expect(splitCommandLine('npx -y @modelcontextprotocol/server-memory')).toEqual({
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-memory']
    })
    expect(splitCommandLine('"/opt/my tools/node" a.js')).toEqual({
      command: '/opt/my tools/node',
      args: ['a.js']
    })
    expect(splitCommandLine('  ')).toEqual({ command: '', args: [] })
  })

  it('规范化时合并命令行参数与参数列表', () => {
    const [server] = normalizeMcpServers([
      { name: 'memory', command: 'npx -y @modelcontextprotocol/server-memory', args: ['--verbose'] }
    ])
    expect(server).toEqual({
      name: 'memory',
      type: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-memory', '--verbose'],
      env: {},
      enabled: true
    })
  })

  it('规范化 HTTP/SSE 传输与请求头', () => {
    const servers = normalizeMcpServers([
      {
        name: 'remote',
        type: 'streamable-http',
        url: ' https://example.com/mcp ',
        headers: {
          Authorization: 'Bearer token',
          'X-Bad\n': 'value',
          'x-trace': 42,
          AUTHORIZATION: 'ignored'
        }
      },
      { name: 'events', type: 'sse', url: 'https://example.com/sse' },
      { name: 'no-url', type: 'http' },
      { name: 'bad-scheme', type: 'http', url: 'ftp://example.com/mcp' },
      { name: 'command-only', type: 'http', command: 'npx' }
    ])

    expect(servers).toEqual([
      {
        name: 'remote',
        type: 'http',
        url: 'https://example.com/mcp',
        headers: { Authorization: 'Bearer token', 'x-trace': '42' },
        enabled: true
      },
      { name: 'events', type: 'sse', url: 'https://example.com/sse', enabled: true }
    ])
  })

  it('过滤非法与重复服务配置', () => {
    const servers = normalizeMcpServers([
      { name: 'Filesystem', command: ' npx ', args: [' -y ', '', 3], env: { TOKEN: 123, bad: null }, enabled: true },
      { name: 'filesystem', command: 'other' },
      { name: 'bad name', command: 'x' },
      { name: 'no-command' },
      { name: 'with__underscore', command: 'x' }
    ])

    expect(servers).toHaveLength(1)
    expect(servers[0]).toEqual({
      name: 'filesystem',
      type: 'stdio',
      command: 'npx',
      args: ['-y'],
      env: { TOKEN: '123' },
      enabled: true
    })
  })
})

describe('MCP HTTP/SSE 传输', () => {
  let fixture

  beforeAll(async () => {
    fixture = await requireCjs('./fixtures/mcpHttpServer.ts').start()
  })

  afterAll(async () => {
    stopMcp()
    await fixture.close()
  })

  it('streamable HTTP：连接、列举并调用工具', async () => {
    const status = await initMcp([{ name: 'web', type: 'http', url: `${fixture.base}/mcp` }])
    expect(status[0]).toEqual(expect.objectContaining({ status: 'ready', type: 'http', toolCount: 2 }))

    const ok = await callMcpTool('mcp__web__echo', { text: 'hi' })
    expect(ok).toEqual(expect.objectContaining({ success: true, content: 'echo:hi' }))

    const failed = await callMcpTool('mcp__web__fail', {})
    expect(failed.success).toBe(false)
    expect(failed.error).toBe('boom')
  })

  it('HTTP 以事件流返回响应时也能解析', async () => {
    const status = await initMcp([{ name: 'stream', type: 'http', url: `${fixture.base}/mcp-stream` }])
    expect(status[0]).toEqual(expect.objectContaining({ status: 'ready', type: 'http', toolCount: 2 }))

    const ok = await callMcpTool('mcp__stream__echo', { text: 'sse-body' })
    expect(ok).toEqual(expect.objectContaining({ success: true, content: 'echo:sse-body' }))
  })

  it('SSE 传输：endpoint 事件后通过消息通道调用', async () => {
    const status = await initMcp([{ name: 'events', type: 'sse', url: `${fixture.base}/sse` }])
    expect(status[0]).toEqual(expect.objectContaining({ status: 'ready', type: 'sse', toolCount: 2 }))

    const ok = await callMcpTool('mcp__events__echo', { text: 'legacy' })
    expect(ok).toEqual(expect.objectContaining({ success: true, content: 'echo:legacy' }))
  })

  it('HTTP 服务不可达时返回连接错误', async () => {
    const status = await initMcp([{ name: 'down', type: 'http', url: 'http://127.0.0.1:1/mcp' }])
    expect(status[0]).toEqual(expect.objectContaining({ status: 'error' }))
    expect(status[0].error).toBeTruthy()
  })

  it('HTTP 返回错误状态码时提示 HTTP 状态', async () => {
    const status = await initMcp([{ name: 'notfound', type: 'http', url: `${fixture.base}/missing` }])
    expect(status[0]).toEqual(expect.objectContaining({ status: 'error' }))
    expect(status[0].error).toContain('404')
  })
})
