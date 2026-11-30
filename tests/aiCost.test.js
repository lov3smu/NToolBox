import { describe, expect, it } from 'vitest'
import {
  AI_MONTHLY_BUDGET_MAX,
  estimateUsageCost,
  formatCostUSD,
  normalizeMonthlyBudget,
  resolveModelPrice
} from '../src/shared/aiCost.js'

describe('normalizeMonthlyBudget', () => {
  it('treats empty and non-positive values as disabled', () => {
    expect(normalizeMonthlyBudget('')).toBe(0)
    expect(normalizeMonthlyBudget(null)).toBe(0)
    expect(normalizeMonthlyBudget(-5)).toBe(0)
    expect(normalizeMonthlyBudget('abc')).toBe(0)
  })

  it('rounds to cents and clamps to the maximum', () => {
    expect(normalizeMonthlyBudget('12.345')).toBe(12.35)
    expect(normalizeMonthlyBudget(AI_MONTHLY_BUDGET_MAX + 1)).toBe(AI_MONTHLY_BUDGET_MAX)
  })
})

describe('resolveModelPrice', () => {
  it('prefers per-model config prices', () => {
    const price = resolveModelPrice({ provider: 'openai', model: 'gpt-4o', inputPrice: 2, outputPrice: 0 })
    expect(price).toEqual({ input: 2, output: 0, source: 'config' })
  })

  it('falls back to built-in prices by model name', () => {
    expect(resolveModelPrice({ provider: 'deepseek', model: 'deepseek-chat' })).toEqual({
      input: 0.28,
      output: 0.42,
      source: 'builtin'
    })
    expect(resolveModelPrice({ provider: 'anthropic', model: 'claude-sonnet-4' }).source).toBe('builtin')
  })

  it('prices local providers at zero', () => {
    expect(resolveModelPrice({ provider: 'ollama', model: 'llama3' })).toEqual({ input: 0, output: 0, source: 'local' })
    expect(resolveModelPrice({ provider: 'lmstudio', model: 'qwen2.5' }).source).toBe('local')
  })

  it('returns null when nothing matches', () => {
    expect(resolveModelPrice({ provider: 'custom', model: 'my-private-model' })).toBeNull()
  })
})

describe('estimateUsageCost', () => {
  it('computes cost per million tokens', () => {
    const cost = estimateUsageCost({ prompt_tokens: 1000000, completion_tokens: 500000 }, { input: 3, output: 15 })
    expect(cost).toBe(10.5)
  })

  it('handles missing usage or price', () => {
    expect(estimateUsageCost(null, { input: 1, output: 2 })).toBe(0)
    expect(estimateUsageCost({ prompt_tokens: 100 }, null)).toBe(0)
  })
})

describe('formatCostUSD', () => {
  it('scales precision with amount', () => {
    expect(formatCostUSD(0)).toBe('$0')
    expect(formatCostUSD(0.001234)).toBe('$0.0012')
    expect(formatCostUSD(0.1234)).toBe('$0.123')
    expect(formatCostUSD(12.3456)).toBe('$12.35')
    expect(formatCostUSD('bad')).toBe('$0')
  })
})
