export const AI_MONTHLY_BUDGET_MAX = 100000

export function normalizeMonthlyBudget(value = undefined) {
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount <= 0) return 0
  return Math.min(AI_MONTHLY_BUDGET_MAX, Math.round(amount * 100) / 100)
}

export const LOCAL_PROVIDER_TYPES = new Set(['ollama', 'lmstudio'])

// 内置价格仅用于粗略估算（美元 / 百万 tokens），可在模型高级参数里按模型覆盖
export const DEFAULT_MODEL_PRICES: Array<[RegExp, number, number]> = [
  [/claude/i, 3, 15],
  [/gemini/i, 1.25, 10],
  [/grok/i, 3, 15],
  [/^gpt|gpt-/i, 1.25, 10],
  [/^o\d/i, 1.1, 4.4],
  [/deepseek/i, 0.28, 0.42],
  [/qwen/i, 0.4, 1.2],
  [/glm/i, 0.6, 2.2],
  [/kimi|moonshot/i, 0.6, 2.5],
  [/minimax/i, 0.3, 1.2],
  [/mimo/i, 0.1, 0.3],
  [/mistral/i, 2, 6],
  [/hunyuan|^hy/i, 0.4, 1.2],
  [/longcat/i, 0.3, 1],
  [/doubao|volc/i, 0.4, 1.2]
]

function toPrice(value) {
  if (value === null || value === undefined || value === '') return null
  const price = Number(value)
  return Number.isFinite(price) && price >= 0 ? price : null
}

export function resolveModelPrice(input: any = {}) {
  const customInput = toPrice(input.inputPrice)
  const customOutput = toPrice(input.outputPrice)
  if (customInput !== null || customOutput !== null) {
    return { input: customInput ?? 0, output: customOutput ?? 0, source: 'config' }
  }
  const provider = String(input.provider || '')
  if (LOCAL_PROVIDER_TYPES.has(provider)) return { input: 0, output: 0, source: 'local' }
  const model = String(input.model || '')
  for (const [pattern, priceIn, priceOut] of DEFAULT_MODEL_PRICES) {
    if (pattern.test(model)) return { input: priceIn, output: priceOut, source: 'builtin' }
  }
  return null
}

export function estimateUsageCost(usage, price) {
  if (!usage || !price) return 0
  const promptTokens = Number(usage.prompt_tokens) || 0
  const completionTokens = Number(usage.completion_tokens) || 0
  const inputPrice = Number(price.input) || 0
  const outputPrice = Number(price.output) || 0
  const cost = (promptTokens * inputPrice + completionTokens * outputPrice) / 1000000
  return Math.round(cost * 1000000) / 1000000
}

export function formatCostUSD(value) {
  const amount = Number(value) || 0
  if (amount <= 0) return '$0'
  if (amount < 0.01) return `$${amount.toFixed(4)}`
  if (amount < 1) return `$${amount.toFixed(3)}`
  return `$${amount.toFixed(2)}`
}
