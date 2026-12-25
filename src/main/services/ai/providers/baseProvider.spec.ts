import { describe, it, expect, vi } from 'vitest'

vi.mock('../../../utils/index', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

import BaseProvider from './BaseProvider'
import MoonshotProvider from './MoonshotProvider'
import MinimaxProvider from './MinimaxProvider'
import ZhipuProvider from './ZhipuProvider'
import DeepSeekProvider from './DeepSeekProvider'
import MimoProvider from './MimoProvider'
import OpencodeProvider from './OpencodeProvider'
import OpencodeGoProvider from './OpencodeGoProvider'
import OpenAIProvider from './OpenAIProvider'
import GoogleProvider from './GoogleProvider'
import AnthropicProvider from './AnthropicProvider'

function createProvider(baseUrl) {
  return new BaseProvider({
    apiKey: 'test-key',
    name: 'Test',
    hostname: 'api.example.com',
    path: '/v1/chat/completions',
    modelsPath: '/v1/models',
    models: [],
    defaultModel: 'test-model',
    baseUrl
  })
}

describe('BaseProvider base URL', () => {
  it('uses provider defaults when no base URL is set', () => {
    const provider = createProvider('')
    expect(provider.hostname).toBe('api.example.com')
    expect(provider.protocol).toBe('https:')
    expect(provider.port).toBe(443)
    expect(provider.path).toBe('/v1/chat/completions')
    expect(provider.modelsPath).toBe('/v1/models')
  })

  it('derives host, port and paths from a custom base URL', () => {
    const provider = createProvider('http://10.0.0.2:8080/custom/v1/')
    expect(provider.hostname).toBe('10.0.0.2')
    expect(provider.protocol).toBe('http:')
    expect(provider.port).toBe(8080)
    expect(provider.path).toBe('/custom/v1/chat/completions')
    expect(provider.modelsPath).toBe('/custom/v1/models')
  })

  it('falls back to provider defaults for invalid base URLs', () => {
    for (const baseUrl of ['not-a-url', 'ftp://api.example.com/v1']) {
      const provider = createProvider(baseUrl)
      expect(provider.hostname).toBe('api.example.com')
      expect(provider.protocol).toBe('https:')
      expect(provider.port).toBe(443)
      expect(provider.path).toBe('/v1/chat/completions')
      expect(provider.modelsPath).toBe('/v1/models')
    }
  })
})

describe('provider thinking options', () => {
  const messages = [{ role: 'user', content: 'hi' }]

  it('uses reasoning_effort and omits temperature for Kimi K3', () => {
    const provider = new MoonshotProvider({ apiKey: 'key' })
    const high = provider.buildRequestBody(messages, [], {
      model: 'kimi-k3',
      thinking: true,
      temperature: 0.2
    })
    expect(high.reasoning_effort).toBe('high')
    expect(high.thinking).toBeUndefined()
    expect(high.temperature).toBeUndefined()

    const low = provider.buildRequestBody(messages, [], { model: 'kimi-k3', thinking: false })
    expect(low.reasoning_effort).toBe('low')

    const auto = provider.buildRequestBody(messages, [], { model: 'kimi-k3' })
    expect(auto.reasoning_effort).toBeUndefined()
    expect(auto.thinking).toBeUndefined()
  })

  it('maps reasoning_effort for OpenAI and Google models', () => {
    const openai = new OpenAIProvider({ apiKey: 'key' })
    const high = openai.buildRequestBody(messages, [], { model: 'gpt-6-sol', thinking: true })
    expect(high.reasoning_effort).toBe('high')
    expect(openai.buildRequestBody(messages, [], { model: 'gpt-6-sol', thinking: false }).reasoning_effort).toBe('low')
    // 带函数工具时 GPT-6 只接受 reasoning_effort=none
    const withTools = openai.buildRequestBody(messages, [{ type: 'function', function: { name: 'x' } }], {
      model: 'gpt-6-sol',
      thinking: true
    })
    expect(withTools.reasoning_effort).toBe('none')
    expect(openai.buildRequestBody(messages, [], { model: 'gpt-6-sol' }).reasoning_effort).toBeUndefined()

    const google = new GoogleProvider({ apiKey: 'key' })
    expect(google.buildRequestBody(messages, [], { model: 'gemini-3.8-flash', thinking: true }).reasoning_effort).toBe(
      'high'
    )
    expect(google.buildRequestBody(messages, [], { model: 'gemini-3.8-flash', thinking: false }).reasoning_effort).toBe(
      'low'
    )
  })

  it('uses adaptive thinking for MiniMax M3.1-Flash', () => {
    const provider = new MinimaxProvider({ apiKey: 'key' })
    const low = provider.buildRequestBody(messages, [], {
      model: 'MiniMax-M3.1-Flash',
      thinking: false
    })
    expect(low.thinking).toEqual({ type: 'adaptive' })
    expect(low.reasoning_effort).toBe('low')
    expect(low.reasoning_split).toBe(true)

    const auto = provider.buildRequestBody(messages, [], { model: 'MiniMax-M3.1-Flash' })
    expect(auto.thinking).toBeUndefined()
    expect(auto.reasoning_split).toBe(true)
  })

  it('disables thinking for MiniMax M3 and leaves legacy models untouched', () => {
    const provider = new MinimaxProvider({ apiKey: 'key' })
    const body = provider.buildRequestBody(messages, [], { model: 'MiniMax-M3', thinking: false })
    expect(body.thinking).toEqual({ type: 'disabled' })
    expect(body.reasoning_split).toBe(true)

    const legacy = provider.buildRequestBody(messages, [], { model: 'MiniMax-M2.5', thinking: false })
    expect(legacy.thinking).toBeUndefined()
    expect(legacy.reasoning_split).toBeUndefined()
  })

  it('keeps GLM-5.3 thinking enabled and maps effort', () => {
    const provider = new ZhipuProvider({ apiKey: 'key' })
    const low = provider.buildRequestBody(messages, [], { model: 'glm-5.3', thinking: false })
    expect(low.thinking).toEqual({ type: 'enabled' })
    expect(low.reasoning_effort).toBe('low')

    const high = provider.buildRequestBody(messages, [], { model: 'glm-5.3', thinking: true })
    expect(high.thinking).toEqual({ type: 'enabled' })
    expect(high.reasoning_effort).toBe('high')
  })

  it('allows disabling thinking for GLM-5.2 and DeepSeek', () => {
    const zhipu = new ZhipuProvider({ apiKey: 'key' })
    expect(zhipu.buildRequestBody(messages, [], { model: 'glm-5.2', thinking: false }).thinking).toEqual({
      type: 'disabled'
    })

    const deepseek = new DeepSeekProvider({ apiKey: 'key' })
    expect(deepseek.buildRequestBody(messages, [], { model: 'deepseek-flash', thinking: false }).thinking).toEqual({
      type: 'disabled'
    })
  })

  it('maps Xiaomi MiMo thinking and omits temperature', () => {
    const provider = new MimoProvider({ apiKey: 'key' })
    const off = provider.buildRequestBody(messages, [], {
      model: 'mimo-v2.6-pro',
      thinking: false,
      temperature: 0.2
    })
    expect(off.thinking).toEqual({ type: 'disabled' })
    expect(off.temperature).toBeUndefined()

    const on = provider.buildRequestBody(messages, [], { model: 'mimo-v2.6-pro', thinking: true })
    expect(on.thinking).toEqual({ type: 'enabled' })
  })

  it('registers OpenCode Zen and Go endpoints', () => {
    const zen = new OpencodeProvider({ apiKey: 'key' })
    expect(zen.hostname).toBe('opencode.ai')
    expect(zen.path).toBe('/inference/openai/v1/chat/completions')
    expect(zen.modelsPath).toBe('/inference/openai/v1/models')
    expect(zen.validateWithChat).toBe(true)

    const go = new OpencodeGoProvider({ apiKey: 'key' })
    expect(go.hostname).toBe('opencode.ai')
    expect(go.path).toBe('/inference/go/openai/v1/chat/completions')
    expect(go.modelsPath).toBe('/inference/go/openai/v1/models')
    expect(go.getHeaders()['x-opencode-session']).toMatch(/^ses_[0-9a-f]{32}$/)
    expect(go.getHeaders()['x-opencode-session']).toBe(go.getHeaders()['x-opencode-session'])
    expect(go.getHeaders({}, 'key', { conversationId: 'conv-1' })['x-opencode-session']).toBe('ses_conv1')
    expect(go.buildRequestBody(messages, [], { model: 'glm-5.3', thinking: true }).thinking).toEqual({
      type: 'enabled'
    })
    expect(go.buildRequestBody(messages, [], { model: 'glm-5.3', thinking: true }).reasoning_effort).toBe('high')
    expect(go.buildRequestBody(messages, [], { model: 'glm-5.2', thinking: false }).thinking).toEqual({
      type: 'disabled'
    })
    expect(
      go.buildRequestBody(messages, [], { model: 'unknown-gateway-model', thinking: true }).thinking
    ).toBeUndefined()
  })

  it('registers OpenAI, Google and Anthropic compatible endpoints', () => {
    const openai = new OpenAIProvider({ apiKey: 'key' })
    expect(openai.hostname).toBe('api.openai.com')
    expect(openai.path).toBe('/v1/chat/completions')
    expect(openai.getHeaders().Authorization).toBe('Bearer key')

    const google = new GoogleProvider({ apiKey: 'key' })
    expect(google.hostname).toBe('generativelanguage.googleapis.com')
    expect(google.path).toBe('/v1beta/openai/chat/completions')
    expect(google.modelsPath).toBe('/v1beta/openai/models')

    const anthropic = new AnthropicProvider({ apiKey: 'key' })
    expect(anthropic.hostname).toBe('api.anthropic.com')
    expect(anthropic.path).toBe('/v1/messages')
    expect(anthropic.modelsPath).toBe('/v1/models')
    const headers = anthropic.getHeaders()
    expect(headers['x-api-key']).toBe('key')
    expect(headers['anthropic-version']).toBe('2023-06-01')
    expect(headers.Authorization).toBeUndefined()
  })

  it('forces non-reasoning mode only when GPT-6 is used with tools', () => {
    const provider = new OpenAIProvider({ apiKey: 'key' })
    const tool = { type: 'function', function: { name: 'ping', parameters: { type: 'object' } } }
    const withTools = provider.buildRequestBody(messages, [tool], { model: 'gpt-6-sol', temperature: 0.2 })
    expect(withTools.reasoning_effort).toBe('none')
    expect(withTools.temperature).toBeUndefined()
    expect(withTools.max_completion_tokens).toBe(8192)
    expect(withTools.max_tokens).toBeUndefined()

    const plain = provider.buildRequestBody(messages, [], { model: 'gpt-6-sol' })
    expect(plain.reasoning_effort).toBeUndefined()

    const luna = provider.buildRequestBody(messages, [tool], { model: 'gpt-6-luna' })
    expect(luna.reasoning_effort).toBe('none')
  })

  it('omits temperature for Claude models', () => {
    const provider = new AnthropicProvider({ apiKey: 'key' })
    const body = provider.buildRequestBody(messages, [], { model: 'claude-sonnet-5-5', temperature: 0.3 })
    expect(body.temperature).toBeUndefined()
    expect(body.max_tokens).toBe(8192)
  })

  it('publishes documented per-model context windows', () => {
    const windows = Object.fromEntries(
      new MoonshotProvider({ apiKey: 'key' }).getModels().map((model) => [model.id, model.contextWindow])
    )
    expect(windows['kimi-k3.1-pro']).toBe(1000000)

    const minimax = new MinimaxProvider({ apiKey: 'key' }).getModels()
    expect(minimax.find((model) => model.id === 'MiniMax-M3.1-Flash').contextWindow).toBe(1000000)
    expect(minimax.find((model) => model.id === 'MiniMax-M3').contextWindow).toBe(1000000)

    const zhipu = new ZhipuProvider({ apiKey: 'key' }).getModels()
    expect(zhipu.find((model) => model.id === 'glm-5.3').contextWindow).toBe(1000000)
    expect(zhipu.find((model) => model.id === 'glm-4.7').contextWindow).toBe(204800)
  })
})

describe('Anthropic native /v1/messages protocol', () => {
  const provider = new AnthropicProvider({ apiKey: 'key' })

  it('keeps the messages path for custom base URLs', () => {
    const custom = new AnthropicProvider({ apiKey: 'key' })
    custom.setBaseUrl('https://proxy.example.com/v1')
    expect(custom.path).toBe('/v1/messages')
    expect(custom.modelsPath).toBe('/v1/models')
  })

  it('converts OpenAI messages into Anthropic content blocks', () => {
    const body = provider.buildRequestBody(
      [
        { role: 'system', content: 'sys-a' },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'hi' },
            { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } }
          ]
        },
        {
          role: 'assistant',
          content: '',
          tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'ping', arguments: '{"n":1}' } }]
        },
        { role: 'tool', tool_call_id: 'call-1', content: 'pong' }
      ],
      [{ type: 'function', function: { name: 'ping', description: 'Ping', parameters: { type: 'object' } } }],
      { model: 'claude-sonnet-5-5', stream: true }
    )

    expect(body.system).toBe('sys-a')
    expect(body.stream).toBe(true)
    expect(body.max_tokens).toBe(8192)
    expect(body.messages[0]).toEqual({
      role: 'user',
      content: [
        { type: 'text', text: 'hi' },
        { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }
      ]
    })
    expect(body.messages[1].content[0]).toEqual({
      type: 'tool_use',
      id: 'call-1',
      name: 'ping',
      input: { n: 1 }
    })
    expect(body.messages[2]).toEqual({
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 'call-1', content: 'pong' }]
    })
    expect(body.tools).toEqual([{ name: 'ping', description: 'Ping', input_schema: { type: 'object' } }])
    expect(body.thinking).toBeUndefined()
  })

  it('enables extended thinking with a budget below max_tokens', () => {
    const body = provider.buildRequestBody([{ role: 'user', content: 'hi' }], [], {
      model: 'claude-sonnet-5-5',
      max_tokens: 8192,
      thinking: true
    })
    expect(body.thinking).toEqual({ type: 'enabled', budget_tokens: 2048 })
  })

  it('parses Anthropic responses', () => {
    const result = provider.parseResponse({
      model: 'claude-sonnet-5-5',
      content: [
        { type: 'thinking', thinking: 'plan' },
        { type: 'text', text: 'hello' },
        { type: 'tool_use', id: 'call-1', name: 'ping', input: { n: 1 } }
      ],
      usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 3 }
    })
    expect(result.content).toBe('hello')
    expect(result.thinking).toBe('plan')
    expect(result.tool_calls).toEqual([
      { id: 'call-1', type: 'function', function: { name: 'ping', arguments: '{"n":1}' } }
    ])
    expect(result.usage).toEqual({
      prompt_tokens: 13,
      completion_tokens: 5,
      total_tokens: 18,
      prompt_tokens_details: { cached_tokens: 3 },
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 3
    })
  })

  it('assembles Anthropic SSE events including tool input deltas', () => {
    const state = provider.createStreamState()
    const events = [
      { type: 'message_start', message: { usage: { input_tokens: 4, output_tokens: 0 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'hel' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'lo' } },
      { type: 'content_block_stop', index: 0 },
      { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'call-1', name: 'ping' } },
      { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"n":' } },
      { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '1}' } },
      { type: 'content_block_stop', index: 1 },
      { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 6 } }
    ]
    const chunks = []
    for (const event of events) {
      provider.handleStreamLine(`data: ${JSON.stringify(event)}`, state, (chunk) => chunks.push(chunk))
    }

    expect(state.content).toBe('hello')
    expect(chunks).toEqual([
      { kind: 'content', text: 'hel' },
      { kind: 'content', text: 'lo' }
    ])
    expect(state.toolCalls).toEqual([
      { id: 'call-1', type: 'function', function: { name: 'ping', arguments: '{"n":1}' } }
    ])
    expect(state.usage).toEqual({ prompt_tokens: 4, completion_tokens: 6, total_tokens: 10 })
    expect(state.error).toBe('')
  })
})

describe('embedded tool calls across providers', () => {
  const tools = [
    {
      type: 'function',
      function: {
        name: 'tool-search',
        parameters: {
          type: 'object',
          properties: { query: { type: 'string' } }
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'file-ops',
        parameters: {
          type: 'object',
          properties: { action: { type: 'string' }, path: { type: 'string' } }
        }
      }
    }
  ]

  it('applies root XML and JSON tool-call fallback in non-local provider parseResponse', () => {
    const openai = new OpenAIProvider({ apiKey: 'key' })
    const xmlResult = openai.parseResponse(
      {
        choices: [
          {
            message: {
              content: '<tool-search><query>文件读取</query></tool-search>'
            }
          }
        ]
      },
      tools
    )
    expect(xmlResult.content).toBe('')
    expect(xmlResult.tool_calls?.[0]?.function.name).toBe('tool-search')
    expect(JSON.parse(xmlResult.tool_calls?.[0]?.function.arguments)).toEqual({ query: '文件读取' })

    const deepseek = new DeepSeekProvider({ apiKey: 'key' })
    const jsonResult = deepseek.parseResponse(
      {
        choices: [
          {
            message: {
              content: '<tool_call>{"name":"file-ops","arguments":{"action":"list","path":"."}}</tool_call>'
            }
          }
        ]
      },
      tools
    )
    expect(jsonResult.content).toBe('')
    expect(jsonResult.tool_calls?.[0]?.function.name).toBe('file-ops')
    expect(JSON.parse(jsonResult.tool_calls?.[0]?.function.arguments)).toEqual({ action: 'list', path: '.' })
  })

  it('parses Anthropic XML text calls without losing native tool_use blocks', () => {
    const provider = new AnthropicProvider({ apiKey: 'key' })
    const result = provider.parseResponse(
      {
        content: [
          {
            type: 'text',
            text: '<function_calls><invoke name="tool-search"><parameter name="query">文件读取</parameter></invoke></function_calls>'
          },
          { type: 'tool_use', id: 'native-1', name: 'file-ops', input: { action: 'list', path: '.' } }
        ],
        model: 'claude-sonnet-5-5',
        usage: { input_tokens: 1, output_tokens: 1 }
      },
      tools
    )
    expect(result.content).toBe('')
    expect(result.tool_calls?.map((call) => call.function.name)).toEqual(['file-ops', 'tool-search'])
    expect(JSON.parse(result.tool_calls?.[1]?.function.arguments)).toEqual({ query: '文件读取' })
  })

  it('filters and parses streamed wrapper markup for OpenAI-compatible providers', async () => {
    const provider = new OpenAIProvider({ apiKey: 'key' })
    const wrapper =
      '<function_calls><invoke name="tool-search"><parameter name="query">文件读取</parameter></invoke></function_calls>'
    provider.chatStreamOnce = vi.fn(async (_messages, _tools, _options, onChunk) => {
      onChunk?.({ kind: 'content', text: '前缀 ' })
      onChunk?.({ kind: 'content', text: '<function_calls><invoke name="tool-search">' })
      onChunk?.({ kind: 'content', text: '<parameter name="query">文件读取</parameter></invoke></function_calls>' })
      return { success: true, content: wrapper, thinking: '' }
    })
    const events = []
    const result = await provider.chatStream([{ role: 'user', content: 'hi' }], tools, { retries: 0 }, (event) =>
      events.push(event)
    )
    expect(
      events
        .filter((event) => event.kind === 'content')
        .map((event) => event.text)
        .join('')
    ).toBe('前缀 ')
    expect(result.tool_calls?.[0]?.function.name).toBe('tool-search')
    expect(result.content).toBe('')
  })

  it('extracts DeepSeek DSML tool calls from OpenCode Go responses and streamed content', async () => {
    const bar = '\uFF5C'
    const dsml = `\n\n<${bar}DSML${bar} calls>
<${bar}DSML${bar} invoke name="tool-search">
<${bar}DSML${bar} parameter name="query" string="true">file ops read write edit search 文件读写</${bar}DSML${bar} parameter>
</${bar}DSML${bar} invoke>
</${bar}DSML${bar} calls>`
    const provider = new OpencodeGoProvider({ apiKey: 'key' })
    const parsed = provider.parseResponse(
      { choices: [{ message: { content: dsml } }], model: 'deepseek-v4.1-flash' },
      tools
    )
    expect(parsed.content).toBe('')
    expect(parsed.tool_calls?.[0]?.function.name).toBe('tool-search')
    expect(JSON.parse(parsed.tool_calls?.[0]?.function.arguments)).toEqual({
      query: 'file ops read write edit search 文件读写'
    })

    provider.chatStreamOnce = vi.fn(async (_messages, _tools, _options, onChunk) => {
      onChunk?.({ kind: 'content', text: '前缀 ' })
      onChunk?.({ kind: 'content', text: `<${bar}DSML${bar} calls>\n<${bar}DSML${bar} invoke name="tool-search">` })
      onChunk?.({
        kind: 'content',
        text: `\n<${bar}DSML${bar} parameter name="query" string="true">文件读取</${bar}DSML${bar} parameter>\n</${bar}DSML${bar} invoke>\n</${bar}DSML${bar} calls>`
      })
      return { success: true, content: dsml, thinking: '' }
    })
    const events = []
    const result = await provider.chatStream([{ role: 'user', content: 'hi' }], tools, { retries: 0 }, (event) =>
      events.push(event)
    )
    expect(
      events
        .filter((event) => event.kind === 'content')
        .map((event) => event.text)
        .join('')
    ).toBe('前缀 ')
    expect(result.tool_calls?.[0]?.function.name).toBe('tool-search')
    expect(result.content).toBe('')
  })
})
