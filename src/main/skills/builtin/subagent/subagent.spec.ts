import { describe, expect, it, vi } from 'vitest'
import handler from './handler'

function tool(name) {
  return { type: 'function', function: { name, description: name, parameters: { type: 'object', properties: {} } } }
}

function createRuntime(overrides = {}) {
  const runChat = vi.fn(async () => ({ success: true, content: '子代理结论：字段为 id、name' }))
  return {
    runChat,
    providerType: 'deepseek',
    model: 'deepseek-chat',
    listToolDefinitions: () => [tool('web-fetch'), tool('db-query'), tool('file-ops'), tool('subagent')],
    ...overrides
  }
}

describe('subagent skill', () => {
  it('delegates with a read-only tool subset and returns the conclusion', async () => {
    const runtime = createRuntime()
    const result: any = await handler({ task: '查一下 users 表结构', context: '只读调查' }, runtime)

    expect(result.success).toBe(true)
    expect(result.content).toBe('子代理结论：字段为 id、name')
    expect(result.metadata.tools).toEqual(['web-fetch', 'db-query'])

    const [messages, options] = runtime.runChat.mock.calls[0]
    expect(messages[0].content).toContain('查一下 users 表结构')
    expect(messages[0].content).toContain('只读调查')
    expect(options.tools.map((item) => item.function.name)).toEqual(['web-fetch', 'db-query'])
    expect(options.provider).toBe('deepseek')
    expect(options.model).toBe('deepseek-chat')
  })

  it('rejects empty tasks and missing runtime support', async () => {
    expect((await handler({}, createRuntime())).error).toBe('缺少子任务描述')
    expect((await handler({ task: '任务' }, { listToolDefinitions: () => [] })).error).toBe(
      '当前没有可供子代理使用的只读工具'
    )
    expect((await handler({ task: '任务' }, { listToolDefinitions: () => [tool('web-fetch')] })).error).toBe(
      '子代理运行环境不可用'
    )
  })

  it('propagates nested agent failures', async () => {
    const runtime = createRuntime({
      runChat: vi.fn(async () => ({ success: false, error: '模型不可用' }))
    })
    const result: any = await handler({ task: '任务' }, runtime)
    expect(result.success).toBe(false)
    expect(result.error).toBe('模型不可用')
    expect(result.metadata.subtasks[0]).toMatchObject({
      task: '任务',
      status: 'error',
      error: '模型不可用'
    })
  })

  it('runs multiple subtasks within selected domains and aggregates outputs', async () => {
    const runChat = vi.fn(async (messages) => {
      const prompt = messages[0].content
      return { success: true, content: prompt.includes('表结构') ? 'users 表字段' : '接口返回 200' }
    })
    const runtime = createRuntime({ runChat })
    const result: any = await handler(
      { tasks: ['查一下表结构', '确认接口状态'], tool_domains: ['database'], max_concurrency: 2 },
      runtime
    )

    expect(result.success).toBe(true)
    expect(result.metadata.subtasks).toHaveLength(2)
    expect(result.metadata.subtasks.every((entry) => entry.status === 'success')).toBe(true)
    expect(result.metadata.domains).toEqual(['database'])
    expect(result.metadata.tools).toEqual(['db-query'])
    expect(result.content).toContain('users 表字段')
    expect(result.content).toContain('接口返回 200')
    expect(runChat).toHaveBeenCalledTimes(2)
    for (const [, options] of runChat.mock.calls) {
      expect(options.tools.map((item) => item.function.name)).toEqual(['db-query'])
    }
  })

  it('stops queued subtasks when the token budget is exhausted', async () => {
    const runChat = vi.fn(async () => ({
      success: true,
      content: '结论',
      usage: { total_tokens: 1500 }
    }))
    const runtime = createRuntime({ runChat })
    const result: any = await handler(
      { tasks: ['任务一', '任务二'], tool_domains: ['web'], max_concurrency: 1, token_budget: 1000 },
      runtime
    )

    expect(result.success).toBe(true)
    expect(runChat).toHaveBeenCalledTimes(1)
    expect(result.metadata.subtasks[0].status).toBe('success')
    expect(result.metadata.subtasks[1].status).toBe('budget')
    expect(result.metadata.totalTokens).toBeGreaterThanOrEqual(1000)
  })

  it('rejects unsupported tool domains', async () => {
    const result: any = await handler({ task: '任务', tool_domains: ['shell'] }, createRuntime())
    expect(result.success).toBe(false)
    expect(result.error).toContain('不支持的子代理工具域')
  })

  it('never exposes MCP tools to subagents', async () => {
    const runtime = createRuntime({
      listToolDefinitions: () => [tool('web-fetch'), tool('mcp__fixture__echo'), tool('mcp__fixture__send')]
    })
    const result: any = await handler({ task: '查一下协议' }, runtime)

    expect(result.success).toBe(true)
    expect(result.metadata.tools).toEqual(['web-fetch'])
    const [, options] = runtime.runChat.mock.calls[0]
    expect(options.tools.map((item) => item.function.name)).toEqual(['web-fetch'])
  })
})
