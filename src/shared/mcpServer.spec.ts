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
  getSkillToolDefinitions: vi.fn(() => [
    {
      function: {
        name: 'timestamp',
        description: '时间戳工具',
        parameters: { type: 'object', properties: { timestamp: { type: 'integer' } }, additionalProperties: false }
      }
    }
  ]),
  getConfig: vi.fn(() => ({ extensions: { mcp_server: { enabled: true, port: 0 } } }))
}))

vi.mock('../main/utils/index', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))
vi.mock('../main/utils/appPaths', () => ({
  getAppPaths: () => ({ dataDir: mocks.dataDir })
}))
vi.mock('../main/services/config', async (importOriginal) => ({
  ...(await importOriginal()),
  getConfig: mocks.getConfig
}))
vi.mock('../main/services/database/readOnlyConnection', () => ({
  prepareConnectionSkillParams: mocks.prepareConnectionSkillParams
}))
vi.mock('../main/services/extensions/skills', () => ({
  executeSkill: mocks.executeSkill,
  getSkillToolDefinitions: mocks.getSkillToolDefinitions
}))

const {
  MCP_GATEWAY_TOOL_NAMES,
  MCP_SERVER_DEFAULT_PORT,
  MCP_SERVER_RATE_LIMIT_DEFAULT,
  MCP_SERVER_TOOL_DEFINITIONS,
  MCP_SERVER_TOOL_NAMES,
  getMcpServerTool,
  isMcpGatewayTool,
  isMcpServerConnectionTool,
  maskPiiDeep,
  maskPiiText,
  normalizeMcpCustomTool,
  normalizeMcpServerConfig
} = await import('./mcpServer')
const { applyMcpServerConfig, getMcpServerStatus, stopMcpServer } = await import('../main/services/servers')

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

  it('配置归一化限制端口范围并补齐网关默认值', () => {
    const defaults = {
      progressive_discovery: false,
      allowed_tools: [],
      rate_limit_per_min: MCP_SERVER_RATE_LIMIT_DEFAULT,
      audit_log: true,
      mask_pii: true,
      allow_write: false,
      allow_destructive: false,
      custom_tools: []
    }
    expect(normalizeMcpServerConfig({ enabled: true, port: 40000 })).toEqual({
      enabled: true,
      port: 40000,
      ...defaults
    })
    expect(normalizeMcpServerConfig({ enabled: 'yes', port: 80 })).toEqual({
      enabled: false,
      port: MCP_SERVER_DEFAULT_PORT,
      ...defaults
    })
    expect(normalizeMcpServerConfig(null)).toEqual({ enabled: false, port: MCP_SERVER_DEFAULT_PORT, ...defaults })
    expect(
      normalizeMcpServerConfig({
        enabled: true,
        progressive_discovery: true,
        allowed_tools: [' ntb_toolbox ', 'ntb_toolbox', ''],
        rate_limit_per_min: 9999,
        audit_log: false,
        mask_pii: false,
        allow_write: true,
        allow_destructive: true
      })
    ).toMatchObject({
      progressive_discovery: true,
      allowed_tools: ['ntb_toolbox'],
      rate_limit_per_min: 600,
      audit_log: false,
      mask_pii: false,
      allow_write: true,
      allow_destructive: true
    })
    expect(normalizeMcpServerConfig({ rate_limit_per_min: -5 }).rate_limit_per_min).toBe(0)
    expect(normalizeMcpServerConfig({ rate_limit_per_min: 'abc' }).rate_limit_per_min).toBe(
      MCP_SERVER_RATE_LIMIT_DEFAULT
    )
  })

  it('自定义发布工具归一化、去重与保留名校验', () => {
    expect(normalizeMcpCustomTool({ skill: 'other-skill' })).toEqual({
      name: 'ntb_other_skill',
      skill: 'other-skill',
      description: ''
    })
    expect(normalizeMcpCustomTool({ skill: 'My Skill!', name: 'ntb_my_skill', description: ' 说明 ' })).toEqual({
      name: 'ntb_my_skill',
      skill: 'My Skill!',
      description: '说明'
    })
    expect(normalizeMcpCustomTool({ skill: 'toolbox', name: 'ntb_toolbox' })).toBeNull()
    expect(normalizeMcpCustomTool({ skill: 'x', name: 'ntb_tool_call' })).toBeNull()
    expect(normalizeMcpCustomTool({ skill: 'x', name: 'Bad-Name' })).toBeNull()
    expect(normalizeMcpCustomTool({ skill: '' })).toBeNull()
    expect(normalizeMcpCustomTool(null)).toBeNull()

    const normalized = normalizeMcpServerConfig({
      custom_tools: [
        { skill: 'timestamp', name: 'ntb_custom_ts' },
        { skill: 'timestamp', name: 'ntb_custom_ts' },
        { skill: 'toolbox', name: 'ntb_toolbox' },
        { skill: 'other-skill' }
      ]
    })
    expect(normalized.custom_tools).toEqual([
      { name: 'ntb_custom_ts', skill: 'timestamp', description: '' },
      { name: 'ntb_other_skill', skill: 'other-skill', description: '' }
    ])
  })

  it('PII 脱敏覆盖邮箱、身份证、银行卡与手机号', () => {
    const masked = maskPiiText(
      '联系 alice@example.com，手机 13800138000，身份证 110105199001011234，卡号 6222021234567890123'
    )
    expect(masked).not.toContain('alice@example.com')
    expect(masked).not.toContain('13800138000')
    expect(masked).not.toContain('110105199001011234')
    expect(masked).not.toContain('6222021234567890123')
    expect(masked).toContain('[已脱敏]')
    expect(maskPiiText(12345)).toBe('12345')
    expect(maskPiiText(null)).toBe('')

    const deep = maskPiiDeep({
      email: 'bob@test.io',
      nested: [{ phone: '13912345678' }, 'carol@test.io'],
      count: 3
    })
    expect(deep.email).toBe('[已脱敏]')
    expect(deep.nested[0].phone).toBe('[已脱敏]')
    expect(deep.nested[1]).toBe('[已脱敏]')
    expect(deep.count).toBe(3)

    const cyclic: any = { mail: 'dave@test.io' }
    cyclic.self = cyclic
    expect(maskPiiDeep(cyclic).self).toBeNull()

    expect(MCP_GATEWAY_TOOL_NAMES).toEqual(['ntb_tool_search', 'ntb_tool_describe', 'ntb_tool_call'])
    expect(isMcpGatewayTool('ntb_tool_call')).toBe(true)
    expect(isMcpGatewayTool('ntb_toolbox')).toBe(false)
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
    expect(mocks.executeSkill).toHaveBeenCalledWith(
      'toolbox',
      { action: 'codec', mode: 'base64', text: 'hi' },
      expect.anything()
    )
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
  it('渐进式发现、权限白名单与自定义工具调用', async () => {
    mocks.getConfig.mockImplementation(() => ({
      extensions: {
        mcp_server: {
          enabled: true,
          port: mocks.port,
          progressive_discovery: true,
          allowed_tools: ['ntb_toolbox', 'ntb_custom_ts'],
          rate_limit_per_min: 0,
          custom_tools: [{ name: 'ntb_custom_ts', skill: 'timestamp', description: '自定义时间戳' }]
        }
      }
    }))
    await applyMcpServerConfig()

    let res = await rpc({ jsonrpc: '2.0', id: 10, method: 'tools/list' })
    let payload = await res.json()
    expect(payload.result.tools.map((tool) => tool.name)).toEqual([...MCP_GATEWAY_TOOL_NAMES])

    res = await rpc({
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: { name: 'ntb_tool_search', arguments: {} }
    })
    payload = await res.json()
    expect(payload.result.isError).toBeUndefined()
    expect(payload.result.structuredContent.tools.map((tool) => tool.name)).toEqual(['ntb_toolbox', 'ntb_custom_ts'])
    expect(payload.result.structuredContent.tools[0].capabilities).toContain('codec')
    expect(payload.result.structuredContent.tools[1]).toMatchObject({ source: 'custom', summary: '自定义时间戳' })

    res = await rpc({
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: { name: 'ntb_tool_search', arguments: { query: 'timestamp' } }
    })
    payload = await res.json()
    expect(payload.result.structuredContent.tools.map((tool) => tool.name)).toEqual(['ntb_custom_ts'])

    res = await rpc({
      jsonrpc: '2.0',
      id: 13,
      method: 'tools/call',
      params: { name: 'ntb_tool_describe', arguments: { names: ['ntb_custom_ts', 'ntb_timestamp'] } }
    })
    payload = await res.json()
    expect(payload.result.structuredContent.tools).toEqual([
      {
        name: 'ntb_custom_ts',
        description: '自定义时间戳',
        inputSchema: {
          type: 'object',
          properties: { timestamp: { type: 'integer' } },
          additionalProperties: false
        },
        source: 'custom'
      }
    ])
    expect(payload.result.structuredContent.missing).toEqual(['ntb_timestamp'])

    mocks.executeSkill.mockClear()
    res = await rpc({
      jsonrpc: '2.0',
      id: 14,
      method: 'tools/call',
      params: { name: 'ntb_tool_call', arguments: { name: 'ntb_custom_ts', arguments: { timestamp: 1700000000 } } }
    })
    payload = await res.json()
    expect(payload.result.isError).toBe(false)
    expect(mocks.executeSkill).toHaveBeenCalledWith('timestamp', { timestamp: 1700000000 }, expect.anything())

    res = await rpc({
      jsonrpc: '2.0',
      id: 15,
      method: 'tools/call',
      params: { name: 'ntb_timestamp', arguments: {} }
    })
    payload = await res.json()
    expect(payload.result.isError).toBe(true)
    expect(payload.result.content[0].text).toContain('ntb_timestamp')

    res = await rpc({
      jsonrpc: '2.0',
      id: 16,
      method: 'tools/call',
      params: { name: 'ntb_tool_call', arguments: { name: 'ntb_tool_search', arguments: {} } }
    })
    payload = await res.json()
    expect(payload.result.isError).toBe(true)

    res = await rpc({
      jsonrpc: '2.0',
      id: 17,
      method: 'tools/call',
      params: { name: 'ntb_tool_call', arguments: { arguments: {} } }
    })
    payload = await res.json()
    expect(payload.result.isError).toBe(true)
  })

  it('只读网关拒绝写工具，allow_write 开启后放行', async () => {
    mocks.getConfig.mockImplementation(() => ({
      extensions: {
        mcp_server: {
          enabled: true,
          port: mocks.port,
          rate_limit_per_min: 0,
          allow_write: false,
          custom_tools: [{ name: 'ntb_writer', skill: 'unknown-write-skill', description: '写操作工具' }]
        }
      }
    }))
    await applyMcpServerConfig()

    mocks.executeSkill.mockClear()
    let res = await rpc({
      jsonrpc: '2.0',
      id: 20,
      method: 'tools/call',
      params: { name: 'ntb_writer', arguments: { action: 'do' } }
    })
    let payload = await res.json()
    expect(payload.result.isError).toBe(true)
    expect(payload.result.content[0].text).toContain('只读模式')
    expect(mocks.executeSkill).not.toHaveBeenCalled()

    const status = getMcpServerStatus()
    expect(status.recentAudit.some((entry) => entry.status === 'denied' && entry.tool === 'ntb_writer')).toBe(true)

    res = await rpc({
      jsonrpc: '2.0',
      id: 21,
      method: 'tools/call',
      params: { name: 'ntb_tool_describe', arguments: { names: ['ntb_writer'] } }
    })
    payload = await res.json()
    expect(payload.result.structuredContent.tools[0].inputSchema).toEqual({
      type: 'object',
      properties: {},
      additionalProperties: true
    })

    mocks.getConfig.mockImplementation(() => ({
      extensions: {
        mcp_server: {
          enabled: true,
          port: mocks.port,
          rate_limit_per_min: 0,
          allow_write: true,
          custom_tools: [{ name: 'ntb_writer', skill: 'unknown-write-skill', description: '写操作工具' }]
        }
      }
    }))
    await applyMcpServerConfig()
    mocks.executeSkill.mockResolvedValueOnce({ success: true, content: 'written', metadata: null })
    res = await rpc({
      jsonrpc: '2.0',
      id: 22,
      method: 'tools/call',
      params: { name: 'ntb_writer', arguments: { action: 'do' } }
    })
    payload = await res.json()
    expect(payload.result.isError).toBe(false)
    expect(mocks.executeSkill).toHaveBeenCalledWith('unknown-write-skill', { action: 'do' }, expect.anything())
  })

  it('破坏性自定义工具还需要 allow_destructive 开关', async () => {
    mocks.getConfig.mockImplementation(() => ({
      extensions: {
        mcp_server: {
          enabled: true,
          port: mocks.port,
          rate_limit_per_min: 0,
          allow_write: true,
          allow_destructive: false,
          custom_tools: [{ name: 'ntb_cmd', skill: 'run-command', description: '执行命令' }]
        }
      }
    }))
    await applyMcpServerConfig()
    mocks.executeSkill.mockClear()
    let res = await rpc({
      jsonrpc: '2.0',
      id: 23,
      method: 'tools/call',
      params: { name: 'ntb_cmd', arguments: { action: 'run', command: 'echo hi' } }
    })
    let payload = await res.json()
    expect(payload.result.isError).toBe(true)
    expect(payload.result.content[0].text).toContain('破坏性操作')
    expect(mocks.executeSkill).not.toHaveBeenCalled()

    mocks.getConfig.mockImplementation(() => ({
      extensions: {
        mcp_server: {
          enabled: true,
          port: mocks.port,
          rate_limit_per_min: 0,
          allow_write: true,
          allow_destructive: true,
          custom_tools: [{ name: 'ntb_cmd', skill: 'run-command', description: '执行命令' }]
        }
      }
    }))
    await applyMcpServerConfig()
    mocks.executeSkill.mockResolvedValueOnce({ success: true, content: 'ran', metadata: null })
    res = await rpc({
      jsonrpc: '2.0',
      id: 24,
      method: 'tools/call',
      params: { name: 'ntb_cmd', arguments: { action: 'run', command: 'echo hi' } }
    })
    payload = await res.json()
    expect(payload.result.isError).toBe(false)
    expect(mocks.executeSkill).toHaveBeenCalledWith(
      'run-command',
      { action: 'run', command: 'echo hi' },
      expect.anything()
    )
  })

  it('工具结果与审计日志执行 PII 脱敏并写入 JSONL', async () => {
    mocks.getConfig.mockImplementation(() => ({
      extensions: {
        mcp_server: {
          enabled: true,
          port: mocks.port,
          rate_limit_per_min: 0,
          audit_log: true,
          mask_pii: true
        }
      }
    }))
    await applyMcpServerConfig()
    mocks.executeSkill.mockResolvedValueOnce({
      success: true,
      content: '邮箱 alice@example.com 手机 13800138000',
      metadata: { owner: 'bob@example.com', nested: ['13912345678'] }
    })
    const res = await rpc({
      jsonrpc: '2.0',
      id: 30,
      method: 'tools/call',
      params: {
        name: 'ntb_toolbox',
        arguments: { action: 'codec', text: 'alice@example.com', mode: 'base64' }
      }
    })
    const payload = await res.json()
    expect(payload.result.isError).toBe(false)
    expect(payload.result.content[0].text).toBe('邮箱 [已脱敏] 手机 [已脱敏]')
    expect(payload.result.structuredContent).toEqual({ owner: '[已脱敏]', nested: ['[已脱敏]'] })

    const status = getMcpServerStatus()
    expect(status.stats.calls).toBeGreaterThan(0)
    expect(status.stats.success).toBeGreaterThan(0)
    const lastEntry = status.recentAudit[status.recentAudit.length - 1]
    expect(lastEntry.tool).toBe('ntb_toolbox')
    expect(lastEntry.args).not.toContain('alice@example.com')
    expect(lastEntry.args).toContain('[已脱敏]')

    const auditFile = path.join(mocks.dataDir, 'mcp-audit.jsonl')
    const lines = fs.readFileSync(auditFile, 'utf8').trim().split('\n')
    const parsedLast = JSON.parse(lines[lines.length - 1])
    expect(parsedLast.tool).toBe('ntb_toolbox')
    expect(parsedLast.args).not.toContain('alice@example.com')
    if (process.platform !== 'win32') {
      expect(fs.statSync(auditFile).mode & 0o777).toBe(0o600)
    }
  })

  it('限流窗口触发 HTTP 429 并返回 Retry-After', async () => {
    const limitedPort = await freePort()
    mocks.getConfig.mockImplementation(() => ({
      extensions: {
        mcp_server: {
          enabled: true,
          port: limitedPort,
          rate_limit_per_min: 2
        }
      }
    }))
    const status = await applyMcpServerConfig()
    expect(status.running).toBe(true)
    const previousPort = mocks.port
    mocks.port = limitedPort
    try {
      let res = await rpc({ jsonrpc: '2.0', id: 40, method: 'ping' })
      expect(res.status).toBe(200)
      res = await rpc({ jsonrpc: '2.0', id: 41, method: 'ping' })
      expect(res.status).toBe(200)
      res = await rpc({ jsonrpc: '2.0', id: 42, method: 'ping' })
      expect(res.status).toBe(429)
      expect(res.headers.get('retry-after')).toBe('60')
      const payload = await res.json()
      expect(payload.error).toBe('请求过于频繁，请稍后再试')
      expect(getMcpServerStatus().stats.rateLimited).toBe(1)
    } finally {
      mocks.port = previousPort
    }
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
