import { describe, expect, it } from 'vitest'
import { resolveModelCapabilities } from './modelCapabilities'

describe('resolveModelCapabilities', () => {
  it('resolves modality and thinking together for direct providers', () => {
    expect(resolveModelCapabilities('openai', 'gpt-6-sol')).toEqual({
      inputTypes: ['text', 'image'],
      thinking: true,
      thinkingStyle: 'reasoning_effort'
    })
    expect(resolveModelCapabilities('openai', 'gpt-4o')).toEqual({
      inputTypes: ['text', 'image'],
      thinking: false,
      thinkingStyle: 'reasoning_effort'
    })
  })

  it('infers gateway and custom model families', () => {
    expect(resolveModelCapabilities('opencode', 'kimi-k3').thinking).toBe(true)
    expect(resolveModelCapabilities('custom_abc', 'glm-5.3').thinkingStyle).toBe('zhipu')
    expect(resolveModelCapabilities('custom_abc', 'unknown-model')).toEqual({
      inputTypes: ['text'],
      thinking: false,
      thinkingStyle: ''
    })
  })

  it('honors explicit inputTypes over inference', () => {
    expect(resolveModelCapabilities('openai', 'gpt-6-sol', ['text']).inputTypes).toEqual(['text'])
    expect(resolveModelCapabilities('openai', 'gpt-6-sol', ['image']).inputTypes).toEqual(['image'])
  })
})
