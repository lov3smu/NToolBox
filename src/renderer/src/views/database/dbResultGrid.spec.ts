import { describe, it, expect } from 'vitest'
import {
  buildRowJsonText,
  buildSelectionJsonText,
  buildSelectionMarkdown,
  clampFrozenCount,
  computeSelectionStats,
  findSearchMatches,
  formatStatNumber,
  rowNumberBase
} from './resultGrid'

describe('rowNumberBase', () => {
  it('derives the page offset for row numbering', () => {
    expect(rowNumberBase(1, 100)).toBe(0)
    expect(rowNumberBase(3, 50)).toBe(100)
    expect(rowNumberBase(0, 100)).toBe(0)
    expect(rowNumberBase(undefined, 100)).toBe(0)
  })
})

describe('clampFrozenCount', () => {
  it('keeps frozen columns within visible columns and the hard cap', () => {
    expect(clampFrozenCount(3, 10)).toBe(3)
    expect(clampFrozenCount(9, 4)).toBe(4)
    expect(clampFrozenCount(9, 20)).toBe(6)
    expect(clampFrozenCount(-2, 5)).toBe(0)
    expect(clampFrozenCount('2', 5)).toBe(2)
  })
})

describe('formatStatNumber', () => {
  it('rounds to four decimals and trims trailing zeros', () => {
    expect(formatStatNumber(1 / 3)).toBe('0.3333')
    expect(formatStatNumber(2.5)).toBe('2.5')
    expect(formatStatNumber('abc')).toBe('0')
  })
})

describe('JSON copy helpers', () => {
  const rows = [
    { id: 1, name: 'Alice', note: null },
    { id: 2, name: 'Bob', note: 'x"y' }
  ]

  it('builds a single row object in field order', () => {
    const text = buildRowJsonText(rows[0], ['id', 'name', 'note'])
    expect(JSON.parse(text)).toEqual({ id: 1, name: 'Alice', note: null })
  })

  it('builds an array for the selection and escapes quotes', () => {
    const text = buildSelectionJsonText(rows, ['id', 'name', 'note'])
    expect(JSON.parse(text)).toEqual([
      { id: 1, name: 'Alice', note: null },
      { id: 2, name: 'Bob', note: 'x"y' }
    ])
  })

  it('supports a custom value getter', () => {
    const text = buildSelectionJsonText(rows, ['double'], (row) => row.id * 2)
    expect(JSON.parse(text)).toEqual([{ double: 2 }, { double: 4 }])
  })
})

describe('Markdown copy helpers', () => {
  const rows = [
    { id: 1, name: 'Alice', note: null },
    { id: 2, name: 'A|B', note: 'line1\nline2' }
  ]

  it('builds a markdown table with header, divider and escaped cells', () => {
    const text = buildSelectionMarkdown(rows, ['id', 'name', 'note'])
    expect(text.split('\n')).toEqual([
      '| id | name | note |',
      '| --- | --- | --- |',
      '| 1 | Alice |  |',
      '| 2 | A\\|B | line1<br>line2 |'
    ])
  })

  it('supports a custom value getter', () => {
    const text = buildSelectionMarkdown([{ id: 3 }], ['double'], (row) => row.id * 2)
    expect(text.split('\n')[2]).toBe('| 6 |')
  })
})

describe('computeSelectionStats', () => {
  const rows = [
    { a: 1, b: '2', c: null },
    { a: '3.5', b: 'n/a', c: true },
    { a: '', b: 4, c: { nested: 1 } }
  ]
  const fields = ['a', 'b', 'c']

  it('counts numeric cells and computes sum/average', () => {
    const stats = computeSelectionStats(rows, fields, { minRow: 0, maxRow: 1, minColumn: 0, maxColumn: 1 })
    expect(stats.rowCount).toBe(2)
    expect(stats.columnCount).toBe(2)
    expect(stats.numericCount).toBe(3)
    expect(stats.sum).toBe(6.5)
    expect(stats.average).toBeCloseTo(2.1667, 3)
  })

  it('ignores empty strings, nulls, booleans and objects', () => {
    const stats = computeSelectionStats(rows, fields, { minRow: 0, maxRow: 2, minColumn: 0, maxColumn: 2 })
    expect(stats.cells).toBe(9)
    expect(stats.numericCount).toBe(4)
    expect(stats.sum).toBe(10.5)
  })

  it('returns null without selection bounds', () => {
    expect(computeSelectionStats(rows, fields, null)).toBeNull()
  })
})

describe('findSearchMatches', () => {
  const rows = [
    { id: 1, name: 'Alice', city: 'Berlin' },
    { id: 2, name: 'Bob', city: 'Paris' },
    { id: 3, name: 'Carol', city: 'berlin' }
  ]
  const fields = ['name', 'city']
  const textOf = (row, field) => String(row[field])

  it('matches case-insensitively across fields', () => {
    const matches = findSearchMatches(rows, fields, 'BERLIN', textOf)
    expect(matches.matchedRows.size).toBe(2)
    expect(matches.list).toEqual([
      { row: rows[0], field: 'city' },
      { row: rows[2], field: 'city' }
    ])
  })

  it('builds per-row field hit sets', () => {
    const matches = findSearchMatches(rows, fields, 'i', textOf)
    expect(matches.hitFields.get(rows[0])).toEqual(new Set(['name', 'city']))
  })

  it('caps the navigation list and flags truncation', () => {
    const matches = findSearchMatches(rows, fields, 'o', textOf, { maxHits: 1 })
    expect(matches.list.length).toBe(1)
    expect(matches.truncated).toBe(true)
  })

  it('returns empty results for a blank term', () => {
    const matches = findSearchMatches(rows, fields, '   ', textOf)
    expect(matches.matchedRows.size).toBe(0)
    expect(matches.list).toEqual([])
    expect(matches.truncated).toBe(false)
  })
})
