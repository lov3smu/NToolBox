import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/main/utils/index.js', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

vi.mock('../src/main/services/ai/budget.js', () => ({
  recordUsageCost: vi.fn(async () => ({ spentUSD: 0.5, limitUSD: 10, level: 0, crossed: null }))
}))

vi.mock('../src/main/services/sqlite/aiUsageRepository.js', () => ({
  insertAiUsageEvent: vi.fn(async () => ({}))
}))

let usageService
let budget
let repository

const originalPath = process.env.NTB_SQLITE_PATH

beforeAll(async () => {
  usageService = await import('../src/main/services/ai/usage.js')
  budget = await import('../src/main/services/ai/budget.js')
  repository = await import('../src/main/services/sqlite/aiUsageRepository.js')
})

afterAll(() => {
  if (originalPath === undefined) delete process.env.NTB_SQLITE_PATH
  else process.env.NTB_SQLITE_PATH = originalPath
})

beforeEach(() => {
  budget.recordUsageCost.mockClear()
  repository.insertAiUsageEvent.mockClear()
})

describe('recordAiUsage', () => {
  it('记录预算并写入台账事件', async () => {
    process.env.NTB_SQLITE_PATH = '/tmp/ntb-usage-test.db'
    const status = await usageService.recordAiUsage({
      source: 'automation',
      provider: 'bailian',
      model: 'qwen-plus',
      sessionId: 'run-1',
      usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 },
      costUSD: 0.02,
      calls: 2
    })

    expect(status).toEqual({ spentUSD: 0.5, limitUSD: 10, level: 0, crossed: null })
    expect(budget.recordUsageCost).toHaveBeenCalledWith(0.02)
    expect(repository.insertAiUsageEvent).toHaveBeenCalledWith({
      source: 'automation',
      provider: 'bailian',
      model: 'qwen-plus',
      sessionId: 'run-1',
      promptTokens: 120,
      completionTokens: 30,
      totalTokens: 150,
      calls: 2,
      costUSD: 0.02
    })
  })

  it('就地 AI 未返回 usage 时按 1 次调用记账并规范化来源', async () => {
    process.env.NTB_SQLITE_PATH = '/tmp/ntb-usage-test.db'
    await usageService.recordAiUsage({ source: 'bogus', provider: 'deepseek', model: 'deepseek-chat' })

    expect(repository.insertAiUsageEvent).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'inline', calls: 1, totalTokens: 0, costUSD: 0 })
    )
  })

  it('测试环境未配置数据库时只记录预算', async () => {
    delete process.env.NTB_SQLITE_PATH
    const status = await usageService.recordAiUsage({ source: 'sql', usage: { total_tokens: 10 }, costUSD: 0.01 })
    expect(status.spentUSD).toBe(0.5)
    expect(budget.recordUsageCost).toHaveBeenCalledWith(0.01)
    expect(repository.insertAiUsageEvent).not.toHaveBeenCalled()
  })

  it('台账写入失败不影响预算结果', async () => {
    process.env.NTB_SQLITE_PATH = '/tmp/ntb-usage-test.db'
    repository.insertAiUsageEvent.mockRejectedValueOnce(new Error('db locked'))
    const status = await usageService.recordAiUsage({ source: 'chat', calls: 1 })
    expect(status.spentUSD).toBe(0.5)
  })
})
