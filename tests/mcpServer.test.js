import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  dataDir: '',
  port: 0,
  executeSkill: vi.fn(async () => ({ success: true, content: 'tool-ok', metadata: { from: 'skill' } })),
  prepareConnectionSkillParams: vi.fn(async () => ({ ok: true })),
  getConfig: vi.fn(() => ({ extensions: { mcp_server: { enabled: true, port: 0 } } }))
}))

vi.mock('../src/main/utils/index.js', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))
vi.mock('../src/main/utils/appPaths.js', () => ({
  getAppPaths: () => ({ dataDir: mocks.dataDir })
}))
vi.mock('../src/main/services/config.js', async (importOriginal) => ({
  ...(await importOriginal()),
  getConfig: mocks.getConfig
}))
vi.mock('../src/main/services/database/readOnlyConnection.js', () => ({
  prepareConnectionSkillParams: mocks.prepareConnectionSkillParams
}))
vi.mock('../src/main/services/extensions/skills.js', () => ({ executeSkill: mocks.executeSkill }))

const {
  MCP_SERVER_DEFAULT_PORT,
  MCP_SERVER_TOOL_DEFINITIONS,
  MCP_SERVER_TOOL_NAMES,
  getMcpServerTool,
  isMcpServerConnectionTool,
  normalizeMcpServerConfig
} = await import('../src/shared/mcpServer.js')
const { applyMcpServerConfig, getMcpServerStatus, stopMcpServer } = await import('../src/main/services/mcpServer.js')

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
}

async function rpc(body, headers = {}) {
  return fetch(`http://127.0.0.1:${mocks.port}/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...headers
    },
    body: JSON.stringify(body)
  })
}

let token = ''

beforeAll(async () => {
  mocks.dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-mcp-server-'))
  mocks.port = await freePort()
  mocks.getConfig.mockImplementation(() => ({
    extensions: { mcp_server: { enabled: true, port: mocks.port } }
  }))
  const status = await applyMcpServerConfig(undefined, { version: '9.9.9' })
  expect(status.running).toBe(true)
  token = status.token
  expect(token).toHaveLength(64)
})

afterAll(() => {
  stopMcpServer()
  fs.rmSync(mocks.dataDir, { recursive: true, force: true })
})

describe('MCP Server 工具目录', () => {
  it('工具名唯一且 schema 合法', () => {
    expect(new Set(MCP_SERVER_TOOL_NAMES).size).toBe(MCP_SERVER_TOOL_NAMES.length)
    for (const tool of MCP_SERVER_TOOL_DEFINITIONS) {
      expect(tool.name).toMatch(/^ntb_[a-z_]+$/)
      expect(typeof tool.skill).toBe('string')
      expect(tool.inputSchema.type).toBe('object')
      expect(getMcpServerTool(tool.name)).toBe(tool)
    }
    expect(getMcpServerTool('nope')).toBeNull()
    expect(isMcpServerConnectionTool('ntb_db_query')).toBe(true)
    expect(isMcpServerConnectionTool('ntb_toolbox')).toBe(false)
  })

  it('配置归一化限制端口范围', () => {
    expect(normalizeMcpServerConfig({ enabled: true, port: 40000 })).toEqual({ enabled: true, port: 40000 })
    expect(normalizeMcpServerConfig({ enabled: 'yes', port: 80 })).toEqual({
      enabled: false,
      port: MCP_SERVER_DEFAULT_PORT
    })
    expect(normalizeMcpServerConfig(null)).toEqual({ enabled: false, port: MCP_SERVER_DEFAULT_PORT })
  })
})

describe('MCP Server HTTP 协议', () => {
  it('拒绝无令牌、跨源与未知路径', async () => {
    let res = await fetch(`http://127.0.0.1:${mocks.port}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    })
    expect(res.status).toBe(401)

    res = await fetch(`http://127.0.0.1:${mocks.port}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, Origin: 'https://evil.test' },
      body: '{}'
    })
    expect(res.status).toBe(403)

    res = await fetch(`http://127.0.0.1:${mocks.port}/other`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: '{}'
    })
    expect(res.status).toBe(404)

    res = await fetch(`http://127.0.0.1:${mocks.port}/mcp`, {
      headers: { Authorization: `Bearer ${token}` }
    })
    expect(res.status).toBe(405)
  })

  it('initialize / tools/list / tools/call', async () => {
    let res = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } })
    expect(res.status).toBe(200)
    let payload = await res.json()
    expect(payload.result.protocolVersion).toBe('2025-03-26')
    expect(payload.result.serverInfo).toMatchObject({ name: 'NToolBox', version: '9.9.9' })

    res = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    payload = await res.json()
    expect(payload.result.tools.map((tool) => tool.name)).toEqual([...MCP_SERVER_TOOL_NAMES])

    res = await rpc({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'ntb_toolbox', arguments: { action: 'codec', mode: 'base64', text: 'hi' } }
    })
    payload = await res.json()
    expect(payload.result.isError).toBe(false)
    expect(payload.result.content[0]).toEqual({ type: 'text', text: 'tool-ok' })
    expect(payload.result.structuredContent).toEqual({ from: 'skill' })
    expect(mocks.executeSkill).toHaveBeenCalledWith('toolbox', { action: 'codec', mode: 'base64', text: 'hi' })
  })

  it('数据库工具先建立只读连接', async () => {
    mocks.executeSkill.mockClear()
    mocks.prepareConnectionSkillParams.mockClear()
    const res = await rpc({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'ntb_db_query', arguments: { action: 'list_databases', connection_name: 'local' } }
    })
    const payload = await res.json()
    expect(payload.result.isError).toBe(false)
    expect(mocks.prepareConnectionSkillParams).toHaveBeenCalledWith('db-query', {
      action: 'list_databases',
      connection_name: 'local'
    })
    expect(mocks.executeSkill).toHaveBeenCalledTimes(1)

    mocks.prepareConnectionSkillParams.mockResolvedValueOnce({ ok: false, error: '未找到数据库连接：missing' })
    const failed = await rpc({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'ntb_db_query', arguments: { action: 'list_tables', connection_name: 'missing' } }
    })
    const failedPayload = await failed.json()
    expect(failedPayload.result.isError).toBe(true)
    expect(failedPayload.result.content[0].text).toBe('未找到数据库连接：missing')
  })

  it('未知工具、方法错误与通知', async () => {
    let res = await rpc({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: { name: 'nope', arguments: {} }
    })
    let payload = await res.json()
    expect(payload.result.isError).toBe(true)

    res = await rpc({ jsonrpc: '2.0', id: 7, method: 'resources/read' })
    payload = await res.json()
    expect(payload.error.code).toBe(-32601)

    res = await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' })
    expect(res.status).toBe(202)

    res = await rpc({ jsonrpc: '2.0', id: 8, method: 'ping' })
    payload = await res.json()
    expect(payload.result).toEqual({})
  })
})

describe('MCP Server 生命周期', () => {
  it('禁用后停止监听', async () => {
    mocks.getConfig.mockImplementation(() => ({
      extensions: { mcp_server: { enabled: false, port: mocks.port } }
    }))
    const status = await applyMcpServerConfig()
    expect(status.running).toBe(false)
    expect(status.url).toBe('')
    expect(getMcpServerStatus().running).toBe(false)
  })
})
