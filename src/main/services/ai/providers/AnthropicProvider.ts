// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import BaseProvider from './BaseProvider'
import { t } from '../../i18n'

const DEFAULT_MAX_TOKENS = 8192
const THINKING_MIN_BUDGET = 1024
const THINKING_MAX_BUDGET = 8192

function textFromContent(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter((part) => part && part.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text)
    .join('\n')
}

function imageBlockFromUrl(url) {
  if (typeof url !== 'string' || !url) return null
  const dataMatch = /^data:([^;]+);base64,(.+)$/s.exec(url)
  if (dataMatch) {
    return { type: 'image', source: { type: 'base64', media_type: dataMatch[1], data: dataMatch[2] } }
  }
  if (/^https?:\/\//i.test(url)) {
    return { type: 'image', source: { type: 'url', url } }
  }
  return null
}

function userBlocks(content) {
  if (typeof content === 'string') return [{ type: 'text', text: content }]
  if (!Array.isArray(content)) return []

  const blocks: any[] = []
  for (const part of content) {
    if (!part || typeof part !== 'object') continue
    if (part.type === 'text' && typeof part.text === 'string') {
      blocks.push({ type: 'text', text: part.text })
    } else if (part.type === 'image_url') {
      const block = imageBlockFromUrl(part.image_url?.url)
      if (block) blocks.push(block)
    }
  }
  return blocks
}

function parseToolInput(rawArguments) {
  if (!rawArguments || typeof rawArguments !== 'string') return {}
  try {
    const parsed = JSON.parse(rawArguments)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function assistantBlocks(message) {
  const blocks: any[] = []
  const text = textFromContent(message.content)
  if (text) blocks.push({ type: 'text', text })
  for (const call of Array.isArray(message.tool_calls) ? message.tool_calls : []) {
    const fn = call?.function
    if (!fn?.name) continue
    blocks.push({
      type: 'tool_use',
      id: call.id || `tool_${blocks.length + 1}`,
      name: fn.name,
      input: parseToolInput(fn.arguments)
    })
  }
  return blocks
}

function toolResultBlocks(message) {
  const text = typeof message.content === 'string' ? message.content : textFromContent(message.content)
  if (!message.tool_call_id) return [{ type: 'text', text: text || ' ' }]
  return [{ type: 'tool_result', tool_use_id: message.tool_call_id, content: text || ' ' }]
}

// OpenAI 兼容消息 → Anthropic messages + 顶层 system
function toAnthropicMessages(messages) {
  const systemParts: any[] = []
  const converted: any[] = []

  for (const message of Array.isArray(messages) ? messages : []) {
    if (!message || !message.role) continue

    if (message.role === 'system' || message.role === 'developer') {
      const text = textFromContent(message.content)
      if (text) systemParts.push(text)
      continue
    }

    const role = message.role === 'assistant' ? 'assistant' : 'user'
    let blocks
    if (role === 'assistant') blocks = assistantBlocks(message)
    else if (message.role === 'tool') blocks = toolResultBlocks(message)
    else blocks = userBlocks(message.content)

    if (blocks.length === 0) continue

    const last = converted[converted.length - 1]
    if (last && last.role === role) last.content.push(...blocks)
    else converted.push({ role, content: blocks })
  }

  return { system: systemParts.join('\n\n'), messages: converted }
}

function toAnthropicTools(tools) {
  if (!Array.isArray(tools)) return []
  const result: any[] = []
  for (const tool of tools) {
    const fn = tool?.type === 'function' ? tool.function : tool
    const name = fn?.name
    if (!name) continue
    const schema =
      fn.parameters && typeof fn.parameters === 'object' ? fn.parameters : { type: 'object', properties: {} }
    result.push({ name, description: fn.description || '', input_schema: schema })
  }
  return result
}

function toOpenAiUsage(usage) {
  if (!usage || typeof usage !== 'object') return null
  const input = Number(usage.input_tokens) || 0
  const output = Number(usage.output_tokens) || 0
  const cached = Number(usage.cache_read_input_tokens) || 0
  const normalized = {
    prompt_tokens: input,
    completion_tokens: output,
    total_tokens: input + output
  }
  if (cached > 0) normalized.prompt_tokens_details = { cached_tokens: cached }
  return normalized
}

function resolveMaxTokens(requested, modelMaxOutput) {
  let value = Number(requested)
  if (!Number.isFinite(value) || value <= 0) value = Number(modelMaxOutput) || DEFAULT_MAX_TOKENS
  if (Number.isFinite(modelMaxOutput) && modelMaxOutput > 0 && value > modelMaxOutput) value = modelMaxOutput
  return Math.max(1, Math.floor(value))
}

class AnthropicProvider extends BaseProvider {
  [key: string]: any
  constructor({ apiKey, timeout, connectionTimeout } = {}) {
    super({
      name: 'Anthropic',
      apiKey,
      hostname: 'api.anthropic.com',
      path: '/v1/messages',
      modelsPath: '/v1/models',
      validateModel: 'claude-haiku-5-5',
      models: [
        {
          id: 'claude-sonnet-5-5',
          name: 'Claude Sonnet 5.5',
          contextWindow: 1000000,
          maxOutput: 128000,
          inputTypes: ['text', 'image']
        },
        {
          id: 'claude-opus-5-5',
          name: 'Claude Opus 5.5',
          contextWindow: 1000000,
          maxOutput: 128000,
          inputTypes: ['text', 'image']
        },
        {
          id: 'claude-fable-5-1',
          name: 'Claude Fable 5.1',
          contextWindow: 1000000,
          maxOutput: 128000,
          inputTypes: ['text', 'image']
        },
        {
          id: 'claude-haiku-5-5',
          name: 'Claude Haiku 5.5',
          contextWindow: 1000000,
          maxOutput: 128000,
          inputTypes: ['text', 'image']
        }
      ],
      defaultModel: 'claude-sonnet-5-5',
      temperatureFixed: true,
      timeout,
      connectionTimeout
    })
  }

  // Anthropic 端点不使用 OpenAI 的 /chat/completions 路径
  setBaseUrl(baseUrl) {
    const ok = super.setBaseUrl(baseUrl)
    if (ok && this.baseUrl) {
      try {
        const basePath = new URL(this.baseUrl).pathname.replace(/\/+$/, '')
        this.path = `${basePath}/messages`
        this.modelsPath = `${basePath}/models`
      } catch {
        // base 已做过校验，这里不会走到
      }
    }
    return ok
  }

  getHeaders(extra = {}, apiKey = this.apiKey) {
    const headers = { 'Content-Type': 'application/json', ...extra }
    const key = typeof apiKey === 'string' ? apiKey.trim() : ''
    if (key) headers['x-api-key'] = key
    headers['anthropic-version'] = '2023-06-01'
    return headers
  }

  buildRequestBody(messages, tools, options = {}) {
    const model = options.model || this.defaultModel
    const { system, messages: converted } = toAnthropicMessages(messages)
    const maxTokens = resolveMaxTokens(options.max_tokens, this.getModelInfo(model)?.maxOutput)

    const body = {
      model,
      max_tokens: maxTokens,
      messages: converted,
      stream: Boolean(options.stream)
    }
    if (system) body.system = system

    const anthropicTools = toAnthropicTools(tools)
    if (anthropicTools.length > 0) body.tools = anthropicTools

    this.applyThinkingOptions(body, options)
    return body
  }

  // Anthropic 扩展思考：budget_tokens 必须小于 max_tokens
  applyThinkingOptions(body, options) {
    if (options.thinking !== true) return
    const budget = Math.min(THINKING_MAX_BUDGET, Math.max(THINKING_MIN_BUDGET, Math.floor(body.max_tokens / 4)))
    if (budget < body.max_tokens) {
      body.thinking = { type: 'enabled', budget_tokens: budget }
    }
  }

  parseResponse(responseData) {
    const blocks = Array.isArray(responseData.content) ? responseData.content : []
    let content = ''
    let thinking = ''
    const toolCalls: any[] = []

    for (const block of blocks) {
      if (!block || typeof block !== 'object') continue
      if (block.type === 'text') content += block.text || ''
      else if (block.type === 'thinking' || block.type === 'redacted_thinking') thinking += block.thinking || ''
      else if (block.type === 'tool_use' && block.name) {
        toolCalls.push({
          id: block.id || `tool_${toolCalls.length + 1}`,
          type: 'function',
          function: { name: block.name, arguments: JSON.stringify(block.input ?? {}) }
        })
      }
    }

    return {
      success: true,
      content,
      thinking,
      tool_calls: toolCalls.length > 0 ? toolCalls : undefined,
      model: responseData.model,
      usage: toOpenAiUsage(responseData.usage)
    }
  }

  createStreamState() {
    return { content: '', thinking: '', usage: null, toolCalls: [], blocks: new Map<any, any>(), error: '' }
  }

  // Anthropic SSE：content_block_start/delta/stop 按 index 组装块，usage 分散在 message_start/delta
  handleStreamLine(line, state, onChunk) {
    if (!line.startsWith('data:')) return
    const data = line.slice(5).trim()
    if (!data || data === '[DONE]') return

    let json
    try {
      json = JSON.parse(data)
    } catch {
      return
    }

    if (json.type === 'message_start') {
      const usage = toOpenAiUsage(json.message?.usage)
      if (usage) state.usage = usage
      return
    }

    if (json.type === 'content_block_start') {
      const block = json.content_block || {}
      if (block.type === 'tool_use') {
        state.blocks.set(json.index, { id: block.id || '', name: block.name || '', json: '' })
      } else {
        const initial = block.type === 'thinking' ? block.thinking : block.text
        if (typeof initial === 'string' && initial) {
          if (block.type === 'thinking') {
            state.thinking += initial
            if (onChunk) onChunk({ kind: 'thinking', text: initial })
          } else {
            state.content += initial
            if (onChunk) onChunk({ kind: 'content', text: initial })
          }
        }
        state.blocks.set(json.index, { type: block.type })
      }
      return
    }

    if (json.type === 'content_block_delta') {
      const delta = json.delta || {}
      if (delta.type === 'text_delta' && typeof delta.text === 'string' && delta.text) {
        state.content += delta.text
        if (onChunk) onChunk({ kind: 'content', text: delta.text })
      } else if (delta.type === 'thinking_delta' && typeof delta.thinking === 'string' && delta.thinking) {
        state.thinking += delta.thinking
        if (onChunk) onChunk({ kind: 'thinking', text: delta.thinking })
      } else if (delta.type === 'input_json_delta') {
        const entry = state.blocks.get(json.index)
        if (entry) entry.json += delta.partial_json || ''
      }
      return
    }

    if (json.type === 'content_block_stop') {
      const entry = state.blocks.get(json.index)
      if (entry?.name) {
        state.toolCalls.push({
          id: entry.id || `tool_${state.toolCalls.length + 1}`,
          type: 'function',
          function: { name: entry.name, arguments: entry.json || '{}' }
        })
      }
      state.blocks.delete(json.index)
      return
    }

    if (json.type === 'message_delta') {
      const usage = toOpenAiUsage({ input_tokens: state.usage?.prompt_tokens, ...json.usage })
      if (usage) state.usage = usage
      return
    }

    if (json.type === 'error') {
      state.error = json.error?.message || t('未知错误')
    }
  }
}

export default AnthropicProvider
