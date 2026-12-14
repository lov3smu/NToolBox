import { describe, expect, it } from 'vitest'
import {
  isPluginModuleDisabled,
  isPluginModuleKey,
  normalizeDisabledPluginModules,
  pluginModuleKey
} from './pluginModules'

describe('pluginModules', () => {
  it('normalizes and deduplicates disabled plugin module keys', () => {
    expect(
      normalizeDisabledPluginModules([
        'Interactive-Module-Example/Quick-Note',
        'interactive-module-example/quick-note',
        'bad key',
        'plugin-only',
        42,
        null
      ])
    ).toEqual(['interactive-module-example/quick-note'])
    expect(normalizeDisabledPluginModules('bad')).toEqual([])
    expect(isPluginModuleKey('interactive-module-example/quick-note')).toBe(true)
    expect(isPluginModuleKey('bad key')).toBe(false)
  })

  it('checks a plugin module against the disabled list', () => {
    const key = pluginModuleKey('Interactive-Module-Example', 'Quick-Note')
    expect(key).toBe('interactive-module-example/quick-note')
    expect(isPluginModuleDisabled('interactive-module-example', 'quick-note', [key])).toBe(true)
    expect(isPluginModuleDisabled('interactive-module-example', 'other', [key])).toBe(false)
    expect(isPluginModuleDisabled('interactive-module-example', 'quick-note', [])).toBe(false)
  })
})
