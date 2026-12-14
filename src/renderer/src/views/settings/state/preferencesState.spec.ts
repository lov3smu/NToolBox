// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { CLIPBOARD_HISTORY_PRESET_LIMITS } from '@shared/clipboardSettings'
import { createPreferencesState } from './preferencesState'
import { createAutoSaveExternalEntries } from './autoSaveExternalEntries'

describe('clipboard history limit state', () => {
  it('keeps the default limit and exposes the expanded presets for suggestions', () => {
    const state = createPreferencesState({ isMac: false })

    expect(state.clipboardPersist.value).toBe(true)
    expect(state.clipboardMaxEntries.value).toBe(120)
    expect(state.clipboardMaxEntriesModel.value).toBe('120')
    expect(state.clipboardLimitOptions.map((option) => option.value)).toEqual(
      CLIPBOARD_HISTORY_PRESET_LIMITS.map((limit) => String(limit))
    )
  })

  it('syncs any valid integer at or above the minimum to the saved value', () => {
    const state = createPreferencesState({ isMac: false })

    for (const limit of [50, 120, 200, 300, 301, 500, 1000, 50000]) {
      state.clipboardMaxEntriesModel.value = String(limit)
      expect(state.clipboardMaxEntries.value).toBe(limit)
    }

    state.clipboardMaxEntriesModel.value = '0500'
    expect(state.clipboardMaxEntries.value).toBe(500)
    expect(state.clipboardMaxEntriesModel.value).toBe('0500')
  })

  it('allows clearing and retyping without jumping and only saves valid integers', () => {
    const state = createPreferencesState({ isMac: false })

    for (const draft of ['', '5', '49', '1.5', '-1', 'abc', 'Infinity', '9007199254740992']) {
      state.clipboardMaxEntriesModel.value = draft
      expect(state.clipboardMaxEntriesModel.value).toBe(draft)
      expect(state.clipboardMaxEntries.value).toBe(120)
    }

    state.clipboardMaxEntriesModel.value = ''
    state.clipboardMaxEntriesModel.value = '50'
    expect(state.clipboardMaxEntries.value).toBe(50)
    expect(state.clipboardMaxEntriesModel.value).toBe('50')
  })

  it('restores the saved value when the draft is committed on blur', () => {
    const state = createPreferencesState({ isMac: false })
    state.clipboardMaxEntriesModel.value = '500'
    state.clipboardMaxEntriesModel.value = 'not-a-number'

    state.clipboardMaxEntriesModel.value = null

    expect(state.clipboardMaxEntries.value).toBe(500)
    expect(state.clipboardMaxEntriesModel.value).toBe('500')
  })

  it('follows external config refreshes even when the local draft is invalid', () => {
    const state = createPreferencesState({ isMac: false })
    state.clipboardMaxEntriesModel.value = '500'
    state.clipboardMaxEntriesModel.value = ''

    state.clipboardMaxEntries.value = 1000
    expect(state.clipboardMaxEntriesModel.value).toBe('1000')

    state.clipboardMaxEntriesModel.value = 'oops'
    state.clipboardMaxEntries.value = 1000
    expect(state.clipboardMaxEntriesModel.value).toBe('1000')
  })

  it('applies the external merge entry through the same saved-value sync', () => {
    const state = createPreferencesState({ isMac: false })
    const entries = createAutoSaveExternalEntries(state).general
    const entry = entries.find((item) => item.path.join('.') === 'clipboard_history.max_entries')
    expect(entry).toBeDefined()

    state.clipboardMaxEntriesModel.value = 'invalid'
    expect(entry?.external({ clipboard_history: { max_entries: 2000 } })).toBe(2000)
    entry?.apply(2000)

    expect(state.clipboardMaxEntries.value).toBe(2000)
    expect(state.clipboardMaxEntriesModel.value).toBe('2000')
  })
})
