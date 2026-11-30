import { describe, it, expect } from 'vitest'
import { buildOmittedToolStub, trimToolMessagesForBudget } from '../src/main/services/agent/contextTrim.js'

function toolMessage(payload, id = 'call') {
  return { role: 'tool', tool_call_id: id, content: JSON.stringify(payload) }
}

function paddedPayload(chars, extra = {}) {
  return { ok: true, data: 'x'.repeat(chars), ...extra }
}

describe('context trim', () => {
  it('no-ops when the context is below the trigger ratio', () => {
    const messages = [
      { role: 'user', content: '你好' },
      toolMessage(paddedPayload(400), 'a'),
      { role: 'assistant', content: '完成' }
    ]
    const result = trimToolMessagesForBudget(messages, { contextWindow: 100000 })
    expect(result.trimmed).toBe(0)
    expect(result.beforeTokens).toBe(result.afterTokens)
    expect(JSON.parse(messages[1].content).omitted).toBeUndefined()
  })

  it('no-ops without a valid window or messages', () => {
    expect(trimToolMessagesForBudget([], { contextWindow: 1000 }).trimmed).toBe(0)
    expect(trimToolMessagesForBudget(null, { contextWindow: 1000 }).trimmed).toBe(0)
    const messages = [toolMessage(paddedPayload(4000), 'a')]
    expect(trimToolMessagesForBudget(messages, { contextWindow: 0 }).trimmed).toBe(0)
  })

  it('replaces the oldest tool results first and keeps the recent ones intact', () => {
    const messages = [{ role: 'user', content: '查询全部数据' }]
    for (let index = 0; index < 20; index += 1) {
      messages.push(toolMessage(paddedPayload(4000), `call_${index}`))
    }
    const result = trimToolMessagesForBudget(messages, {
      contextWindow: 4000,
      keepRecentToolMessages: 6
    })
    expect(result.trimmed).toBeGreaterThan(0)
    expect(result.afterTokens).toBeLessThan(result.beforeTokens)
    expect(result.trimmed).toBe(14)

    const toolMessages = messages.filter((message) => message.role === 'tool')
    const omitted = toolMessages.filter((message) => JSON.parse(message.content).omitted)
    expect(omitted).toHaveLength(result.trimmed)
    toolMessages.slice(0, result.trimmed).forEach((message) => {
      expect(JSON.parse(message.content).omitted).toBe(true)
      expect(JSON.parse(message.content).note).toContain('result-read')
    })
    toolMessages.slice(-6).forEach((message) => {
      expect(JSON.parse(message.content).omitted).toBeUndefined()
    })
    expect(messages[0].content).toBe('查询全部数据')
  })

  it('preserves result_id so the model can re-read omitted results', () => {
    const messages = [toolMessage(paddedPayload(4000, { result_id: 'abc123' }), 'call_a')]
    for (let index = 0; index < 7; index += 1) {
      messages.push(toolMessage(paddedPayload(4000), `call_${index}`))
    }
    const result = trimToolMessagesForBudget(messages, { contextWindow: 2000, keepRecentToolMessages: 6 })
    expect(result.trimmed).toBeGreaterThan(0)
    const stub = JSON.parse(messages[0].content)
    expect(stub.omitted).toBe(true)
    expect(stub.result_id).toBe('abc123')
  })

  it('skips short tool results and non-tool messages', () => {
    const messages = [
      { role: 'user', content: 'y'.repeat(20000) },
      toolMessage({ ok: true }, 'short'),
      { role: 'assistant', content: '继续' }
    ]
    const result = trimToolMessagesForBudget(messages, { contextWindow: 1000, keepRecentToolMessages: 1 })
    expect(result.trimmed).toBe(0)
    expect(messages[0].content).toHaveLength(20000)
    expect(messages[1].content).toBe('{"ok":true}')
  })

  it('builds a stub carrying error text when present', () => {
    const stub = JSON.parse(
      buildOmittedToolStub(JSON.stringify({ error: 'connection refused "timeout"', result_id: 'r1' }))
    )
    expect(stub.omitted).toBe(true)
    expect(stub.truncated).toBe(true)
    expect(stub.result_id).toBe('r1')
    expect(stub.error).toContain('connection refused')
  })
})
