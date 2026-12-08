import { describe, expect, it } from 'vitest'
import { estimateTextTokens } from '../ai/tokens'
import { CHAT_ONLY_SYSTEM_PROMPT, SYSTEM_PROMPT, buildSystemPrompt } from './prompts'

describe('system prompt budget', () => {
  it('keeps the tool-mode system prompt compact', () => {
    expect(SYSTEM_PROMPT.length).toBeLessThan(1200)
    expect(estimateTextTokens(SYSTEM_PROMPT)).toBeLessThan(900)
    expect(SYSTEM_PROMPT).toContain('不得伪造数据')
    expect(SYSTEM_PROMPT).toContain('tool-search')
    expect(CHAT_ONLY_SYSTEM_PROMPT.length).toBeLessThan(160)
  })

  it('only appends the deferred tool hint without duplicating tool names', () => {
    const prompt = buildSystemPrompt(
      true,
      '',
      [{ function: { name: 'db-query', description: 'query', parameters: { type: 'object' } } }],
      '',
      '',
      '',
      '',
      '已连接 MCP：mail。先调用 tool-search。'
    )
    expect(prompt).toContain('已连接 MCP：mail')
    expect(prompt).not.toContain('- db-query')
  })
})
