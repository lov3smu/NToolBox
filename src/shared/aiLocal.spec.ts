import { describe, expect, it } from 'vitest'
import {
  filterToolsForAiMode,
  isLocalProviderType,
  isToolAllowedInPureLocal,
  isToolBlockedByLocalPolicy,
  normalizeAiLocalCompression,
  normalizeAiLocalConfig,
  resolveToolExecutionScope,
  shouldUseLocalCompression
} from './aiLocal'

const tool = (name) => ({ type: 'function', function: { name } })

describe('aiLocal shared config', () => {
  it('normalizes defaults and invalid fields', () => {
    expect(normalizeAiLocalConfig()).toEqual({
      pure_mode: false,
      compression: 'auto',
      allow_tools: [],
      block_tools: []
    })
    expect(normalizeAiLocalConfig({ pure_mode: 'yes', compression: 'bad', allow_tools: [' ', 1, 'redis'] })).toEqual({
      pure_mode: false,
      compression: 'auto',
      allow_tools: ['redis'],
      block_tools: []
    })
    expect(normalizeAiLocalCompression('heuristic')).toBe('heuristic')
    expect(normalizeAiLocalCompression('nope', 'provider')).toBe('provider')
    expect(
      normalizeAiLocalConfig({ pure_mode: true, compression: 'provider', block_tools: ['redis', 'redis'] })
    ).toEqual({
      pure_mode: true,
      compression: 'provider',
      allow_tools: [],
      block_tools: ['redis']
    })
  })

  it('detects local providers', () => {
    expect(isLocalProviderType('ollama')).toBe(true)
    expect(isLocalProviderType('lmstudio')).toBe(true)
    expect(isLocalProviderType('openai')).toBe(false)
    expect(isLocalProviderType('')).toBe(false)
  })
})

describe('aiLocal pure mode tool policy', () => {
  it('blocks external tools and mcp connectors in pure mode', () => {
    expect(isToolAllowedInPureLocal('db-query', { pure_mode: true })).toBe(false)
    expect(isToolAllowedInPureLocal('http-request', { pure_mode: true })).toBe(false)
    expect(isToolAllowedInPureLocal('mcp__mail__send', { pure_mode: true })).toBe(false)
    expect(isToolAllowedInPureLocal('file-ops', { pure_mode: true })).toBe(true)
    expect(isToolAllowedInPureLocal('toolbox', { pure_mode: true })).toBe(true)
  })

  it('honors block and allow lists in pure mode', () => {
    expect(isToolAllowedInPureLocal('toolbox', { pure_mode: true, block_tools: ['toolbox'] })).toBe(false)
    expect(isToolAllowedInPureLocal('file-ops', { pure_mode: true, allow_tools: ['file-ops', 'result-read'] })).toBe(
      true
    )
    expect(isToolAllowedInPureLocal('toolbox', { pure_mode: true, allow_tools: ['file-ops'] })).toBe(false)
  })

  it('applies local policy outside pure mode only for local providers', () => {
    expect(isToolBlockedByLocalPolicy('redis', { pure_mode: false }, { localProvider: false })).toBe(false)
    expect(
      isToolBlockedByLocalPolicy('redis', { pure_mode: false, block_tools: ['redis'] }, { localProvider: true })
    ).toBe(true)
    expect(isToolBlockedByLocalPolicy('redis', { pure_mode: true }, { localProvider: false })).toBe(true)
    expect(
      isToolBlockedByLocalPolicy('toolbox', { pure_mode: true, allow_tools: ['file-ops'] }, { localProvider: true })
    ).toBe(true)
  })

  it('filters tool definitions for mode and provider', () => {
    const definitions = [tool('file-ops'), tool('redis'), tool('mcp__mail__list'), tool('toolbox')]
    expect(filterToolsForAiMode(definitions, { pure_mode: false })).toEqual(definitions)
    expect(filterToolsForAiMode(definitions, { pure_mode: true }).map((item) => item.function.name)).toEqual([
      'file-ops',
      'toolbox'
    ])
    expect(
      filterToolsForAiMode(
        definitions,
        { pure_mode: true, allow_tools: ['file-ops', 'redis'] },
        { localProvider: true }
      ).map((item) => item.function.name)
    ).toEqual(['file-ops'])
    expect(
      filterToolsForAiMode(definitions, { pure_mode: false, block_tools: ['toolbox'] }, { localProvider: true }).map(
        (item) => item.function.name
      )
    ).toEqual(['file-ops', 'redis', 'mcp__mail__list'])
  })
})

describe('aiLocal compression and execution scope', () => {
  it('selects local compression by mode, provider and option', () => {
    expect(
      shouldUseLocalCompression({ localConfig: { pure_mode: true, compression: 'provider' }, providerType: 'openai' })
    ).toBe(true)
    expect(shouldUseLocalCompression({ localConfig: { compression: 'heuristic' }, providerType: 'openai' })).toBe(true)
    expect(shouldUseLocalCompression({ localConfig: { compression: 'provider' }, providerType: 'ollama' })).toBe(false)
    expect(shouldUseLocalCompression({ localConfig: { compression: 'auto' }, providerType: 'ollama' })).toBe(true)
    expect(shouldUseLocalCompression({ localConfig: { compression: 'auto' }, providerType: 'openai' })).toBe(false)
    expect(
      shouldUseLocalCompression({
        localConfig: { compression: 'auto' },
        providerType: 'openai',
        scenarioProviderType: 'lmstudio'
      })
    ).toBe(true)
  })

  it('reports where tools execute', () => {
    expect(resolveToolExecutionScope('file-ops')).toBe('local')
    expect(resolveToolExecutionScope('redis')).toBe('external')
    expect(resolveToolExecutionScope('mcp__mail__send')).toBe('external')
  })
})
