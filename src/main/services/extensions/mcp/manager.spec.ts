import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const state: any = {
    instances: [] as any[],
    toolsByServer: new Map<string, any[]>(),
    audits: [] as any[],
    callToolCalls: [] as any[],
    callTool: async (_server: string, _tool: string, _args: any) => ({
      content: [{ type: 'text', text: 'ok' }]
    })
  }
  class McpClient {
    server: any
    started = false
    stopped = false
    onToolsChanged: any = null
    onExit: any = null
    constructor(server: any) {
      this.server = server
      state.instances.push(this)
    }
    async start() {
      this.started = true
      return state.toolsByServer.get(this.server.name) || []
    }
    stop() {
      this.stopped = true
    }
    async callTool(tool: string, args: any) {
      state.callToolCalls.push({ server: this.server.name, tool, args })
      return await state.callTool(this.server.name, tool, args)
    }
  }
  return {
    state,
    McpClient,
    recordMcpToolCall: (entry: any) => {
      state.audits.push(entry)
    }
  }
})

vi.mock('../../../utils', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

vi.mock('../../i18n', () => ({
  t: (key: string) => key
}))

vi.mock('./client', () => ({ McpClient: mocks.McpClient }))
vi.mock('./audit', () => ({ recordMcpToolCall: mocks.recordMcpToolCall }))

const { manager } = await import('./manager')

function server(overrides: any = {}) {
  return {
    name: 'fixture',
    type: 'stdio',
    command: 'node',
    args: ['fixture.js'],
    enabled: true,
    ...overrides
  }
}

function echoTool() {
  return {
    name: 'echo',
    description: 'Echo',
    annotations: { readOnlyHint: true },
    inputSchema: { type: 'object', properties: { text: { type: 'string' } } }
  }
}

beforeEach(() => {
  manager.stopAll()
  mocks.state.instances.length = 0
  mocks.state.toolsByServer.clear()
  mocks.state.audits.length = 0
  mocks.state.callToolCalls.length = 0
  mocks.state.callTool = async () => ({ content: [{ type: 'text', text: 'ok' }] })
})

describe('MCP manager 连接禁用与调用失败边界', () => {
  it('disables a running connector and rejects old tool calls without touching the old client', async () => {
    mocks.state.toolsByServer.set('fixture', [echoTool()])
    await manager.reload([server()])
    expect(manager.getToolDefinitions().map((item: any) => item.function.name)).toEqual(['mcp__fixture__echo'])
    const firstClient = mocks.state.instances[0]

    await manager.reload([server({ enabled: false })])
    expect(firstClient.stopped).toBe(true)
    expect(manager.getToolDefinitions()).toEqual([])

    const result = await manager.callTool('mcp__fixture__echo', { text: 'hi' })
    expect(result.success).toBe(false)
    expect(mocks.state.callToolCalls).toHaveLength(0)
    expect(mocks.state.audits).toHaveLength(0)
  })

  it('never registers tools for connectors disabled from the start', async () => {
    mocks.state.toolsByServer.set('fixture', [echoTool()])
    const status = await manager.reload([server({ enabled: false })])
    expect(status[0]).toMatchObject({ name: 'fixture', status: 'disabled', toolCount: 0 })
    expect(manager.getToolDefinitions()).toEqual([])
    expect((await manager.callTool('mcp__fixture__echo', {})).success).toBe(false)
    expect(mocks.state.callToolCalls).toHaveLength(0)
  })

  it('records failed and timed-out calls in the MCP audit without marking success', async () => {
    mocks.state.toolsByServer.set('fixture', [echoTool()])
    mocks.state.callTool = async () => {
      throw new Error('MCP 请求超时')
    }
    await manager.reload([server()])

    const result = await manager.callTool('mcp__fixture__echo', { text: 'secret-value' })
    expect(result.success).toBe(false)
    expect(result.error).toContain('MCP 请求超时')
    expect(mocks.state.callToolCalls).toHaveLength(1)
    expect(mocks.state.audits).toEqual([
      expect.objectContaining({
        server: 'fixture',
        tool: 'echo',
        status: 'error',
        error: 'MCP 请求超时'
      })
    ])
  })
})
