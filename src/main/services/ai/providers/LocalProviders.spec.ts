import { describe, expect, it, vi } from 'vitest'
import { OllamaProvider } from './LocalProviders'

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
  }
]

const rawReply = `<tool-search>
<query>文件读取 检索 编辑 写入 命令执行</query>
</tool-search>`

function messageResponse(content) {
  return { choices: [{ message: { content } }] }
}

describe('LocalProvider XML tool calls', () => {
  it('extracts XML tool calls from non-stream responses', () => {
    const provider = new OllamaProvider({})
    const result: any = provider.parseResponse(messageResponse(rawReply), tools)
    expect(result.content).toBe('')
    expect(result.tool_calls).toHaveLength(1)
    expect(result.tool_calls[0].function.name).toBe('tool-search')
    expect(JSON.parse(result.tool_calls[0].function.arguments)).toEqual({
      query: '文件读取 检索 编辑 写入 命令执行'
    })
  })

  it('extracts XML tool calls from streamed content and strips the markup', () => {
    const provider = new OllamaProvider({})
    const result = provider.finalizeStreamedToolCalls({ content: rawReply }, [], tools)
    expect(result.content).toBe('')
    expect(result.toolCalls).toHaveLength(1)
    expect(result.toolCalls[0].function.name).toBe('tool-search')
    expect(JSON.parse(result.toolCalls[0].function.arguments).query).toBe('文件读取 检索 编辑 写入 命令执行')
  })

  it('normalizes non-stream chat content through the shared BaseProvider path', async () => {
    const provider = new OllamaProvider({})
    provider.makeRequest = vi.fn(async () => ({ success: true, data: messageResponse(rawReply) }))
    const result: any = await provider.chat([{ role: 'user', content: 'hi' }], tools, { retries: 0 })
    expect(result.tool_calls).toHaveLength(1)
    expect(result.tool_calls[0].function.name).toBe('tool-search')
    expect(result.content).toBe('')
  })

  it('filters streamed XML chunks from content events and parses the result', async () => {
    const provider = new OllamaProvider({})
    provider.chatStreamOnce = vi.fn(async (_messages, _tools, _options, onChunk) => {
      onChunk?.({ kind: 'thinking', text: '思考' })
      onChunk?.({ kind: 'content', text: '前缀 ' })
      onChunk?.({ kind: 'content', text: '<tool-' })
      onChunk?.({ kind: 'content', text: 'search>' })
      onChunk?.({ kind: 'content', text: '<query>文件读取</query>' })
      onChunk?.({ kind: 'content', text: '</tool-search> 后缀' })
      return { success: true, content: '<tool-search><query>文件读取</query></tool-search>', thinking: '' }
    })

    const events = []
    const result: any = await provider.chatStream([{ role: 'user', content: 'hi' }], tools, { retries: 0 }, (event) =>
      events.push(event)
    )

    expect(
      events
        .filter((event) => event.kind === 'content')
        .map((event) => event.text)
        .join('')
    ).toBe('前缀  后缀')
    expect(events.some((event) => event.kind === 'thinking' && event.text === '思考')).toBe(true)
    expect(result.tool_calls).toHaveLength(1)
    expect(result.tool_calls[0].function.name).toBe('tool-search')
    expect(JSON.parse(result.tool_calls[0].function.arguments)).toEqual({ query: '文件读取' })
    expect(result.content).toBe('')
  })
})
