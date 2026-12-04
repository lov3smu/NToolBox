import { describe, expect, it, vi } from 'vitest'

const now = Date.now()

vi.mock('../src/main/services/sqlite/chatRepository.js', () => ({
  loadChatSessionMetaRows: vi.fn(async () => [
    {
      id: 'session-a',
      title: '会话 A',
      workspace: '/work/a',
      provider: 'bailian',
      model: 'qwen-plus',
      updatedAt: now,
      usage: { prompt_tokens: 1000, completion_tokens: 500, total_tokens: 1500, calls: 2, costUSD: 0.2 }
    }
  ])
}))

vi.mock('../src/main/services/sqlite/aiUsageRepository.js', () => ({
  loadAiUsageEvents: vi.fn(async () => [
    {
      source: 'automation',
      provider: 'bailian',
      model: 'qwen-plus',
      promptTokens: 400,
      completionTokens: 100,
      totalTokens: 500,
      calls: 1,
      costUSD: 0.1,
      createdAt: now
    },
    {
      source: 'sql',
      totalTokens: 200,
      calls: 1,
      costUSD: 0.05,
      createdAt: now
    },
    {
      source: 'chat',
      totalTokens: 1500,
      calls: 2,
      costUSD: 0.2,
      createdAt: now
    }
  ])
}))

vi.mock('../src/main/services/ai/budget.js', () => ({
  getBudgetStatus: vi.fn(async () => ({ month: '2026-12', spentUSD: 0.35, limitUSD: 10, ratio: 0.035, level: 0 }))
}))

describe('getCostReport', () => {
  it('合并会话与其他入口用量，且不重复统计对话事件', async () => {
    const { getCostReport } = await import('../src/main/services/ai/costReport.js')
    const report = await getCostReport({ range: 'all' })

    expect(report.success).toBe(true)
    expect(report.total.costUSD).toBe(0.35)
    expect(report.total.calls).toBe(4)
    expect(report.total.totalTokens).toBe(2200)
    expect(report.total.sessions).toBe(1)
    expect(report.sources.map((item) => item.source)).toEqual(['chat', 'automation', 'sql'])
    expect(report.sources[0]).toEqual(
      expect.objectContaining({ source: 'chat', calls: 2, totalTokens: 1500, costUSD: 0.2 })
    )
    expect(report.budget.limitUSD).toBe(10)
  })
})
