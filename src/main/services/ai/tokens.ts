const MESSAGE_OVERHEAD = 4
const IMAGE_TOKEN_COST = 800

const CJK_PATTERN = /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/

export function estimateTextTokens(text) {
  if (typeof text !== 'string' || !text) return 0
  let cjk = 0
  for (const char of text) {
    if (CJK_PATTERN.test(char)) cjk += 1
  }
  const other = Math.max(0, text.length - cjk)
  return Math.ceil(cjk + other / 4)
}

export function estimateContentTokens(content) {
  if (typeof content === 'string') return estimateTextTokens(content)
  if (!Array.isArray(content)) return 0
  let total = 0
  for (const part of content) {
    if (!part || typeof part !== 'object') continue
    if (part.type === 'text') total += estimateTextTokens(part.text || '')
    else if (part.type === 'image_url' || part.type === 'image' || part.type === 'input_image') {
      total += IMAGE_TOKEN_COST
    } else if (part.type === 'thinking' || part.type === 'reasoning') {
      total += estimateTextTokens(part.thinking || part.text || part.reasoning || '')
    } else total += estimateTextTokens(JSON.stringify(part))
  }
  return total
}

export function estimateToolCallsTokens(toolCalls) {
  if (!Array.isArray(toolCalls)) return 0
  let total = 0
  for (const call of toolCalls) {
    const fn = call?.function || call
    total += estimateTextTokens(`${fn?.name || ''}${fn?.arguments || ''}`)
  }
  return total
}

export function estimateToolsTokens(tools) {
  if (!Array.isArray(tools) || tools.length === 0) return 0
  return estimateTextTokens(JSON.stringify(tools))
}

export function estimateThinkingTokens(message) {
  if (!message || typeof message !== 'object') return 0
  let total = 0
  if (typeof message.reasoning_content === 'string') total += estimateTextTokens(message.reasoning_content)
  else if (typeof message.reasoning === 'string') total += estimateTextTokens(message.reasoning)
  if (Array.isArray(message.thinking_blocks)) {
    for (const block of message.thinking_blocks) {
      if (!block || typeof block !== 'object') continue
      if (typeof block.thinking === 'string') total += estimateTextTokens(block.thinking)
      else if (typeof block.text === 'string') total += estimateTextTokens(block.text)
      else if (typeof block.data === 'string') total += estimateTextTokens(block.data)
    }
  }
  return total
}

export function estimateMessagesTokens(messages) {
  if (!Array.isArray(messages)) return 0
  let total = 0
  for (const message of messages) {
    if (!message) continue
    total += MESSAGE_OVERHEAD + estimateContentTokens(message.content) + estimateThinkingTokens(message)
    if (message.tool_calls) total += estimateToolCallsTokens(message.tool_calls)
  }
  return total
}

export function normalizeUsage(rawUsage) {
  if (!rawUsage || typeof rawUsage !== 'object') return null
  const rawPrompt = Number(rawUsage.prompt_tokens ?? rawUsage.input_tokens)
  const rawCompletion = Number(rawUsage.completion_tokens ?? rawUsage.output_tokens)
  const rawTotal = Number(rawUsage.total_tokens)
  if (!Number.isFinite(rawPrompt) && !Number.isFinite(rawCompletion)) return null
  const prompt = Number.isFinite(rawPrompt) ? rawPrompt : 0
  const completion = Number.isFinite(rawCompletion) ? rawCompletion : 0
  const details = rawUsage.prompt_tokens_details || rawUsage.input_tokens_details || {}
  const completionDetails = rawUsage.completion_tokens_details || rawUsage.output_tokens_details || {}
  const rawCached = Number(details.cached_tokens ?? rawUsage.prompt_cache_hit_tokens ?? rawUsage.cached_tokens)
  const rawReasoning = Number(
    completionDetails.reasoning_tokens ?? rawUsage.reasoning_tokens ?? rawUsage.thinking_tokens
  )
  const rawCacheCreation = Number(
    rawUsage.cache_creation_input_tokens ??
      details.cache_creation_tokens ??
      details.cache_creation_input_tokens ??
      rawUsage.cache_creation_tokens
  )
  const normalized: any = {
    prompt_tokens: prompt,
    completion_tokens: completion,
    total_tokens: Number.isFinite(rawTotal) ? rawTotal : prompt + completion,
    cached_tokens: Number.isFinite(rawCached) && rawCached > 0 ? rawCached : 0
  }
  if (Number.isFinite(rawReasoning) && rawReasoning > 0) normalized.reasoning_tokens = rawReasoning
  if (Number.isFinite(rawCacheCreation) && rawCacheCreation > 0) normalized.cache_creation_tokens = rawCacheCreation
  return normalized
}
