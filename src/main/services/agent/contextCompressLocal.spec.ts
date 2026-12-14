import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  config: { ai: { provider: 'bailian', local: {} } },
  providerType: 'bailian',
  scenarioType: 'bailian',
  chat: vi.fn()
}))

vi.mock('../../utils', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))
vi.mock('../config', () => ({
  getConfig: () => state.config
}))
vi.mock('../ai/index', () => ({
  getProvider: () => ({
    name: '测试平台',
    validateConfig: () => ({ valid: true }),
    chat: state.chat
  })
}))
vi.mock('./providerRoutes', () => ({
  getProviderConfig: () => ({ providerType: state.providerType, providerConfig: {} }),
  resolveScenarioRoute: () => ({ type: state.scenarioType, provider: null, model: null })
}))

const { buildCompressionTranscript, buildLocalCompressionSummary, compressChatContext } =
  await import('./contextCompress')

describe('local context compression', () => {
  beforeEach(() => {
    state.config = { ai: { provider: 'bailian', local: {} } }
    state.providerType = 'bailian'
    state.scenarioType = 'bailian'
    state.chat.mockReset()
  })

  it('builds a structured summary from transcript without calling a model', () => {
    const { transcript } = buildCompressionTranscript([
      { role: 'user', content: '帮我检查 /data/app.db 的索引' },
      {
        role: 'assistant',
        content: '我先查询表结构',
        tool_calls: [{ function: { name: 'db-query', arguments: '{"action":"list_tables","database":"shop"}' } }]
      },
      { role: 'tool', content: '表列表：orders, users；错误：连接超时，待确认' }
    ])
    const summary = buildLocalCompressionSummary({
      priorSummary: '- 已有结论：共 3 张表',
      transcript
    })
    expect(summary).toContain('## 目标与进展')
    expect(summary).toContain('## 已确认的事实与数据')
    expect(summary).toContain('## 关键参数')
    expect(summary).toContain('## 已完成的动作与结果')
    expect(summary).toContain('## 未解决问题与下一步')
    expect(summary).toContain('/data/app.db')
    expect(summary).toContain('db-query')
    expect(summary).toContain('orders, users')
    expect(summary).toContain('待确认')
    expect(summary).toContain('已有结论：共 3 张表')
  })

  it('compresses locally in pure local mode even when provider compression is configured', async () => {
    state.config = { ai: { provider: 'bailian', local: { pure_mode: true, compression: 'provider' } } }
    const history = Array.from({ length: 8 }, (_, index) => ({
      role: index % 2 === 0 ? 'user' : 'assistant',
      content: `第 ${index} 条消息`
    }))
    const result: any = await compressChatContext(history, { keepRecent: 2 })
    expect(result.success).toBe(true)
    expect(result.local).toBe(true)
    expect(result.skipped).toBeUndefined()
    expect(result.compressedCount).toBe(6)
    expect(result.keptCount).toBe(2)
    expect(result.summary).toContain('第 0 条消息')
    expect(result.summary).toContain('## 目标与进展')
    expect(result.usage).toBeNull()
    expect(state.chat).not.toHaveBeenCalled()
  })

  it('uses local compression when the current or scenario provider is local', async () => {
    state.providerType = 'ollama'
    const history = Array.from({ length: 8 }, (_, index) => ({
      role: index % 2 === 0 ? 'user' : 'assistant',
      content: `消息 ${index}`
    }))
    const result: any = await compressChatContext(history, { keepRecent: 3 })
    expect(result.success).toBe(true)
    expect(result.local).toBe(true)
    expect(state.chat).not.toHaveBeenCalled()

    state.providerType = 'bailian'
    state.scenarioType = 'lmstudio'
    const scenarioResult: any = await compressChatContext(history, { keepRecent: 3 })
    expect(scenarioResult.success).toBe(true)
    expect(scenarioResult.local).toBe(true)
    expect(state.chat).not.toHaveBeenCalled()
  })

  it('keeps provider compression for remote providers by default', async () => {
    state.chat.mockResolvedValueOnce({ success: true, content: '- 云端摘要', usage: { total_tokens: 12 } })
    const history = Array.from({ length: 8 }, (_, index) => ({
      role: index % 2 === 0 ? 'user' : 'assistant',
      content: `消息 ${index}`
    }))
    const result: any = await compressChatContext(history, { keepRecent: 2 })
    expect(result.success).toBe(true)
    expect(result.local).toBeUndefined()
    expect(result.summary).toBe('- 云端摘要')
    expect(state.chat).toHaveBeenCalledTimes(1)
  })
})
