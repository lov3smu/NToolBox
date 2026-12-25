import { inferModelInputTypes, normalizeModelInputTypes } from './aiAttachments'

// 思考参数规则的唯一来源：style 决定请求体字段，pattern 决定模型是否支持
const THINKING_RULES = {
  bailian: { style: 'enable_thinking', pattern: /qwen3/i },
  moonshot: { style: 'moonshot', pattern: /kimi-k3/i },
  zhipu: { style: 'zhipu', pattern: /^glm-(5|4\.7)/i },
  minimax: { style: 'minimax', pattern: /^MiniMax-M3/i },
  volcengine: { style: 'thinking', pattern: /doubao-seed/i },
  deepseek: { style: 'thinking', pattern: /deepseek-(v4|reasoner|flash)/i },
  mimo: { style: 'thinking', pattern: /mimo-v2\.6/i },
  openai: { style: 'reasoning_effort', pattern: /^gpt-(5|6)/i },
  google: { style: 'reasoning_effort', pattern: /^gemini-(3|4)/i },
  anthropic: { style: 'anthropic', pattern: /^claude/i }
}

// 网关与自定义服务商的模型来自多家上游，按模型族推断对应的思考参数风格
const FAMILY_THINKING_RULES = [
  { style: 'reasoning_effort', pattern: /^claude/i },
  { style: 'enable_thinking', pattern: /qwen3/i },
  { style: 'moonshot', pattern: /kimi-k3/i },
  { style: 'zhipu', pattern: /^glm-(5|4\.7)/i },
  { style: 'minimax', pattern: /^MiniMax-M3/i },
  { style: 'thinking', pattern: /doubao-seed/i },
  { style: 'thinking', pattern: /deepseek-(v4|reasoner|flash)/i },
  { style: 'thinking', pattern: /mimo-v2\.6/i },
  { style: 'reasoning_effort', pattern: /^gpt-(5|6)/i },
  { style: 'reasoning_effort', pattern: /^gemini-(3|4)/i }
]

function isGatewayProvider(providerType) {
  const type = typeof providerType === 'string' ? providerType : ''
  return type === 'opencode' || type === 'opencode_go' || type === 'custom' || type.startsWith('custom_')
}

function inferThinkingStyle(modelId) {
  const id = typeof modelId === 'string' ? modelId : ''
  if (!id) return ''
  for (const rule of FAMILY_THINKING_RULES) {
    if (rule.pattern.test(id)) return rule.style
  }
  return ''
}

export function getThinkingStyle(providerType, modelId = '') {
  const rule = THINKING_RULES[providerType]
  if (rule) return rule.style
  if (isGatewayProvider(providerType)) return inferThinkingStyle(modelId)
  return ''
}

export function supportsThinking(providerType, modelId) {
  const id = typeof modelId === 'string' ? modelId : ''
  if (!id) return false
  const rule = THINKING_RULES[providerType]
  if (rule) return rule.pattern.test(id)
  if (isGatewayProvider(providerType)) return Boolean(inferThinkingStyle(id))
  return false
}

// 统一模型能力解析：模态与思考支持始终一起计算，避免各入口各自推断
export function resolveModelCapabilities(providerType, modelId, inputTypes = undefined) {
  return {
    inputTypes: normalizeModelInputTypes(inputTypes ?? inferModelInputTypes(modelId)),
    thinking: supportsThinking(providerType, modelId),
    thinkingStyle: getThinkingStyle(providerType, modelId)
  }
}

export { FAMILY_THINKING_RULES, THINKING_RULES, inferThinkingStyle, isGatewayProvider }
