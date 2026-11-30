import { describe, expect, it } from 'vitest'
import {
  CUSTOM_PROVIDER_LIMIT,
  CUSTOM_PROVIDER_PREFIX,
  createCustomProviderId,
  isCustomProviderId,
  normalizeCustomProviders
} from '../src/shared/customProviders.js'

describe('custom provider contract', () => {
  it('detects custom provider ids', () => {
    expect(isCustomProviderId('custom_abc123')).toBe(true)
    expect(isCustomProviderId(CUSTOM_PROVIDER_PREFIX)).toBe(false)
    expect(isCustomProviderId('openrouter')).toBe(false)
    expect(isCustomProviderId(null)).toBe(false)
    expect(isCustomProviderId(42)).toBe(false)
  })

  it('normalizes provider entries and drops invalid items', () => {
    const list = normalizeCustomProviders([
      { id: 'custom_abc123', name: '  团队网关  ' },
      { id: 'custom_abc123', name: 'duplicate' },
      { id: 'openrouter', name: 'invalid id' },
      null,
      { id: 'custom_def456' },
      { id: 'custom_ghi789', name: 42 }
    ])
    expect(list).toEqual([
      { id: 'custom_abc123', name: '团队网关' },
      { id: 'custom_def456', name: '自定义服务商' },
      { id: 'custom_ghi789', name: '自定义服务商' }
    ])
  })

  it('returns an empty list for non-arrays', () => {
    expect(normalizeCustomProviders(undefined)).toEqual([])
    expect(normalizeCustomProviders({ id: 'custom_abc123' })).toEqual([])
  })

  it('caps the provider list and truncates long names', () => {
    const many = Array.from({ length: CUSTOM_PROVIDER_LIMIT + 5 }, (_, index) => ({
      id: `custom_${index.toString(36)}`,
      name: 'x'.repeat(100)
    }))
    const list = normalizeCustomProviders(many)
    expect(list).toHaveLength(CUSTOM_PROVIDER_LIMIT)
    expect(list[0].name.length).toBe(60)
  })

  it('creates unique custom ids with the expected prefix', () => {
    const first = createCustomProviderId([])
    const second = createCustomProviderId([first])
    expect(isCustomProviderId(first)).toBe(true)
    expect(isCustomProviderId(second)).toBe(true)
    expect(second).not.toBe(first)
  })
})
