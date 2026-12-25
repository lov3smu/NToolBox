import { describe, it, expect } from 'vitest'
import {
  CLIPBOARD_HISTORY_MIN_ENTRIES,
  CLIPBOARD_HISTORY_PRESET_LIMITS,
  CLIPBOARD_HISTORY_LIMITS,
  DEFAULT_CLIPBOARD_HISTORY_LIMIT,
  isValidClipboardHistoryLimit,
  normalizeClipboardHistoryLimit,
  normalizeClipboardHistoryConfig
} from './clipboardSettings'

describe('clipboard history limit contract', () => {
  it('keeps the legacy preset export and exposes expanded presets and the minimum', () => {
    expect(CLIPBOARD_HISTORY_LIMITS).toBe(CLIPBOARD_HISTORY_PRESET_LIMITS)
    expect(CLIPBOARD_HISTORY_PRESET_LIMITS).toEqual([50, 120, 200, 300, 500, 1000, 2000, 5000])
    expect(CLIPBOARD_HISTORY_MIN_ENTRIES).toBe(50)
    expect(DEFAULT_CLIPBOARD_HISTORY_LIMIT).toBe(120)
  })

  it('validates safe integers at or above the minimum without a product upper bound', () => {
    for (const limit of [50, 120, 200, 300, 500, 1000, 50000]) {
      expect(isValidClipboardHistoryLimit(limit)).toBe(true)
      expect(normalizeClipboardHistoryLimit(limit)).toBe(limit)
    }
    for (const invalid of [
      49,
      0,
      -1,
      50.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
      null,
      undefined,
      true
    ]) {
      expect(isValidClipboardHistoryLimit(invalid)).toBe(false)
      expect(normalizeClipboardHistoryLimit(invalid)).toBe(DEFAULT_CLIPBOARD_HISTORY_LIMIT)
    }
    expect(isValidClipboardHistoryLimit('500')).toBe(false)
    expect(normalizeClipboardHistoryLimit('500')).toBe(500)
  })
})

describe('normalizeClipboardHistoryConfig', () => {
  it('enables persistence and the default limit for missing input', () => {
    expect(normalizeClipboardHistoryConfig(null)).toEqual({
      persist: true,
      max_entries: DEFAULT_CLIPBOARD_HISTORY_LIMIT
    })
    expect(normalizeClipboardHistoryConfig([])).toEqual({
      persist: true,
      max_entries: DEFAULT_CLIPBOARD_HISTORY_LIMIT
    })
  })

  it('accepts any integer at or above the minimum, including values above the old 300 cap', () => {
    for (const limit of [...CLIPBOARD_HISTORY_LIMITS, 301, 500, 1000, 50000]) {
      expect(normalizeClipboardHistoryConfig({ persist: false, max_entries: limit })).toEqual({
        persist: false,
        max_entries: limit
      })
    }
    expect(normalizeClipboardHistoryConfig({ max_entries: '200' }).max_entries).toBe(200)
    expect(normalizeClipboardHistoryConfig({ max_entries: ' 50000 ' }).max_entries).toBe(50000)
  })

  it('rejects invalid limits and falls back to the default', () => {
    for (const invalid of [
      49,
      0,
      -1,
      50.5,
      '50.5',
      'nope',
      '',
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1
    ]) {
      expect(normalizeClipboardHistoryConfig({ max_entries: invalid }).max_entries).toBe(
        DEFAULT_CLIPBOARD_HISTORY_LIMIT
      )
    }
  })

  it('ignores non-boolean persistence flags', () => {
    expect(normalizeClipboardHistoryConfig({ persist: 'no' }).persist).toBe(true)
  })
})
