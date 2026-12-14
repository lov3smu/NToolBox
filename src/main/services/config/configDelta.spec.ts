import { describe, expect, it } from 'vitest'
import { buildConfigDelta } from './configDelta'

describe('buildConfigDelta', () => {
  it('keeps only changed leaf fields when the local payload differs from its baseline', () => {
    const base = {
      appearance: { theme: 'system', font_size: 'medium' },
      update: { auto_update: true, check_interval: 1 },
      notifications: { upload_done: 'system', backup_done: 'system' }
    }
    const next = {
      appearance: { theme: 'system', font_size: 'large' },
      update: { auto_update: true, check_interval: 1 },
      notifications: { upload_done: 'off', backup_done: 'system' }
    }

    expect(buildConfigDelta(base, next)).toEqual({
      appearance: { font_size: 'large' },
      notifications: { upload_done: 'off' }
    })
  })

  it('includes additions and whole replaced arrays but omits removed object keys', () => {
    const base = {
      ai: { fallback: { models: ['openai:gpt-4o'] }, agent: { tool_allowlist: ['file-ops'] } },
      sql_generator: { databases: ['main'], script_types: [{ name: 'table', description: 'a' }] }
    }
    const next = {
      ai: {
        fallback: { models: ['openai:gpt-4o', 'bailian:qwen'] },
        agent: { tool_allowlist: ['file-ops'] }
      },
      sql_generator: { databases: ['main', 'report'], script_types: [{ name: 'table', description: 'b' }] },
      new_section: { enabled: true }
    }

    expect(buildConfigDelta(base, next)).toEqual({
      ai: { fallback: { models: ['openai:gpt-4o', 'bailian:qwen'] } },
      sql_generator: {
        databases: ['main', 'report'],
        script_types: [{ name: 'table', description: 'b' }]
      },
      new_section: { enabled: true }
    })

    expect(buildConfigDelta({ nested: { keep: 1, remove: 2 } }, { nested: { keep: 1 } })).toEqual({})
  })

  it('ignores object key order and undefined values', () => {
    const base = { a: { x: 1, y: 2 }, b: [1, { c: 2 }] }
    const next = { a: { y: 2, x: 1 }, b: [1, { c: 2 }], ignored: undefined }

    expect(buildConfigDelta(base, next)).toEqual({})
    expect(buildConfigDelta(undefined, { a: 1 })).toEqual({ a: 1 })
  })

  it('merges array edits onto a newer current value and preserves current-only changes', () => {
    const base = {
      ai: { fallback: { models: ['bailian:qwen'] }, agent: { tool_allowlist: ['file-ops'] } }
    }
    const next = {
      ai: {
        fallback: { models: ['bailian:qwen', 'local:one'] },
        agent: { tool_allowlist: ['file-ops'] }
      }
    }
    const current = {
      ai: {
        fallback: { models: ['bailian:qwen', 'external:two'] },
        agent: { tool_allowlist: ['file-ops', 'memory'] }
      }
    }

    expect(buildConfigDelta(base, next, current)).toEqual({
      ai: { fallback: { models: ['bailian:qwen', 'local:one', 'external:two'] } }
    })
  })

  it('keeps local array elements on overlap and appends external additions', () => {
    const base = { ai: { custom_providers: [{ id: 'a', name: 'A' }] } }
    const next = {
      ai: {
        custom_providers: [
          { id: 'a', name: 'A-local' },
          { id: 'b', name: 'B' }
        ]
      }
    }
    const current = {
      ai: {
        custom_providers: [
          { id: 'a', name: 'A-external' },
          { id: 'c', name: 'C' }
        ]
      }
    }

    expect(buildConfigDelta(base, next, current)).toEqual({
      ai: {
        custom_providers: [
          { id: 'a', name: 'A-local' },
          { id: 'b', name: 'B' },
          { id: 'c', name: 'C' }
        ]
      }
    })
  })
})
