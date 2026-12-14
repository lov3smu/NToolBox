import { describe, it, expect } from 'vitest'
import {
  CLIPBOARD_HISTORY_VERSION,
  MAX_CLIPBOARD_ENTRIES,
  mergeHistoryEntry,
  normalizeStoredHistory,
  trimHistory
} from './clipboardHistory'

function makeEntry(id, overrides = {}) {
  return {
    id,
    type: 'text',
    text: `内容 ${id}`,
    fingerprint: `fp-${id}`,
    pinned: false,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides
  }
}

function makeImage(id, chars = 100, overrides = {}) {
  return makeEntry(id, {
    type: 'image',
    text: undefined,
    image: `data:image/png;base64,${'A'.repeat(chars)}`,
    ...overrides
  })
}

function makeFileImage(id, bytes = 100, overrides = {}) {
  return makeEntry(id, {
    type: 'image',
    text: undefined,
    imagePath: `/data/clipboard-images/${id}.png`,
    thumbnail: 'data:image/png;base64,AAAA',
    imageBytes: bytes,
    ...overrides
  })
}

describe('trimHistory', () => {
  it('keeps the newest unpinned entries and never drops pinned ones', () => {
    const entries = [makeEntry('a', { pinned: true }), makeEntry('b'), makeEntry('c'), makeEntry('d'), makeEntry('e')]

    expect(trimHistory(entries, 3).map((entry) => entry.id)).toEqual(['a', 'b', 'c'])
  })

  it('retains all pinned entries even when they exceed the limit', () => {
    const entries = [makeEntry('a', { pinned: true }), makeEntry('b', { pinned: true }), makeEntry('c')]
    expect(trimHistory(entries, 1).map((entry) => entry.id)).toEqual(['a', 'b'])
  })

  it('returns the same list when it fits', () => {
    const entries = [makeEntry('a'), makeEntry('b')]
    expect(trimHistory(entries, MAX_CLIPBOARD_ENTRIES)).toBe(entries)
  })

  it('trims a large history to an arbitrary limit above 300', () => {
    const entries = Array.from({ length: 1000 }, (_value, index) => makeEntry(`entry-${index}`))
    const trimmed = trimHistory(entries, 500)
    expect(trimmed).toHaveLength(500)
    expect(trimmed[0].id).toBe('entry-0')
    expect(trimmed[499].id).toBe('entry-499')
  })

  it('drops older images once the total image budget is exceeded', () => {
    const entries = [makeImage('new', 100), makeImage('mid', 100), makeImage('old', 100)]
    const trimmed = trimHistory(entries, 10, 200)
    expect(trimmed.map((entry) => entry.id)).toEqual(['new', 'mid'])
  })

  it('always keeps pinned images and evicts unpinned ones first', () => {
    const entries = [makeImage('pinned', 100, { pinned: true }), makeImage('fresh', 100), makeImage('old', 100)]
    const trimmed = trimHistory(entries, 10, 120)
    expect(trimmed.map((entry) => entry.id)).toEqual(['pinned'])
  })

  it('does not apply the image budget to text entries', () => {
    const entries = [makeEntry('text'), makeImage('image', 100)]
    const trimmed = trimHistory(entries, 10, 10)
    expect(trimmed.map((entry) => entry.id)).toEqual(['text'])
  })

  it('uses stored byte sizes for file-backed images', () => {
    const entries = [makeFileImage('new', 150), makeFileImage('old', 150)]
    const trimmed = trimHistory(entries, 10, 200)
    expect(trimmed.map((entry) => entry.id)).toEqual(['new'])
  })
})

describe('mergeHistoryEntry', () => {
  it('moves an existing fingerprint to the front and updates its timestamp', () => {
    const entries = [makeEntry('a'), makeEntry('b')]
    const merged = mergeHistoryEntry(entries, makeEntry('b', { updatedAt: 2000 }), 10)

    expect(merged.map((entry) => entry.id)).toEqual(['b', 'a'])
    expect(merged[0].createdAt).toBe(1000)
    expect(merged[0].updatedAt).toBe(2000)
  })

  it('adds new entries at the front without duplicating fingerprints', () => {
    const merged = mergeHistoryEntry([makeEntry('a')], makeEntry('b'), 2)
    expect(merged.map((entry) => entry.id)).toEqual(['b', 'a'])

    const again = mergeHistoryEntry(merged, makeEntry('b', { updatedAt: 3000 }), 2)
    expect(again.map((entry) => entry.id)).toEqual(['b', 'a'])
    expect(again).toHaveLength(2)
  })
})

describe('normalizeStoredHistory', () => {
  it('drops malformed entries and duplicate fingerprints', () => {
    const stored = normalizeStoredHistory({
      version: CLIPBOARD_HISTORY_VERSION,
      paused: true,
      entries: [
        makeEntry('a', { updatedAt: 1000 }),
        makeEntry('a-duplicate', { fingerprint: 'fp-a', updatedAt: 2000 }),
        { id: 'broken' },
        makeEntry('image', { type: 'image', text: undefined, image: 'data:image/png;base64,AAAA' })
      ]
    })

    expect(stored.paused).toBe(true)
    expect(stored.entries.map((entry) => entry.id)).toEqual(['a', 'image'])
    expect(stored.entries[1].image).toBe('data:image/png;base64,AAAA')
    expect(stored.entries[1].text).toBeUndefined()
  })

  it('sorts by updatedAt and supports the legacy array format', () => {
    const stored = normalizeStoredHistory([
      makeEntry('old', { updatedAt: 1000 }),
      makeEntry('new', { updatedAt: 2000 })
    ])
    expect(stored.paused).toBe(false)
    expect(stored.entries.map((entry) => entry.id)).toEqual(['new', 'old'])
  })

  it('returns an empty state for invalid input', () => {
    expect(normalizeStoredHistory(null)).toEqual({ entries: [], paused: false })
    expect(normalizeStoredHistory({ entries: 'nope' })).toEqual({ entries: [], paused: false })
  })

  it('keeps file-backed image metadata and drops the legacy data URL', () => {
    const stored = normalizeStoredHistory({
      entries: [makeFileImage('file', 2048, { image: 'data:image/png;base64,AAAA' })]
    })
    expect(stored.entries).toHaveLength(1)
    expect(stored.entries[0]).toEqual(
      expect.objectContaining({
        imagePath: '/data/clipboard-images/file.png',
        thumbnail: 'data:image/png;base64,AAAA',
        imageBytes: 2048
      })
    )
    expect(stored.entries[0].image).toBeUndefined()
  })

  it('honors a custom entry limit', () => {
    const stored = normalizeStoredHistory(
      {
        entries: [
          makeEntry('a', { updatedAt: 3000 }),
          makeEntry('b', { updatedAt: 2000 }),
          makeEntry('c', { updatedAt: 1000 })
        ]
      },
      2
    )
    expect(stored.entries.map((entry) => entry.id)).toEqual(['a', 'b'])
  })
})
