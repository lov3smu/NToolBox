import { describe, expect, it } from 'vitest'
import { groupAnchorId, resolveActiveGroupIndex } from './dashboardGroups'

describe('resolveActiveGroupIndex', () => {
  it('returns -1 before reaching the first group', () => {
    expect(resolveActiveGroupIndex([800, 1400, 2000], 0)).toBe(-1)
    expect(resolveActiveGroupIndex([800], 799)).toBe(-1)
    expect(resolveActiveGroupIndex([], 500)).toBe(-1)
  })

  it('activates the last group whose top has passed the viewport offset', () => {
    expect(resolveActiveGroupIndex([800, 1400, 2000], 820)).toBe(0)
    expect(resolveActiveGroupIndex([800, 1400, 2000], 1400)).toBe(1)
    expect(resolveActiveGroupIndex([800, 1400, 2000], 2400)).toBe(2)
  })

  it('accounts for the sticky nav offset', () => {
    expect(resolveActiveGroupIndex([800, 1400], 740, 60)).toBe(0)
    expect(resolveActiveGroupIndex([800, 1400], 730, 60)).toBe(-1)
  })

  it('highlights the last group when the scroll reaches the bottom', () => {
    expect(resolveActiveGroupIndex([800, 1400, 2000], 1200, 60, true)).toBe(2)
    expect(resolveActiveGroupIndex([800, Number.POSITIVE_INFINITY], 900, 60, true)).toBe(0)
    expect(resolveActiveGroupIndex([], 0, 0, true)).toBe(-1)
  })

  it('ignores malformed input', () => {
    expect(resolveActiveGroupIndex(null, 100)).toBe(-1)
    expect(resolveActiveGroupIndex([null, 'x', 300, Number.NaN], 400)).toBe(2)
  })
})

describe('groupAnchorId', () => {
  it('builds stable section anchors', () => {
    expect(groupAnchorId(0)).toBe('dash-group-0')
    expect(groupAnchorId(4)).toBe('dash-group-4')
  })
})
