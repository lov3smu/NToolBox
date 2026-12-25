import { describe, expect, it } from 'vitest'
import { computeGridColumnCount, computeVirtualRange } from './useExplorerVirtual'

describe('computeGridColumnCount', () => {
  it('mirrors auto-fill columns for a given container width and gap', () => {
    expect(computeGridColumnCount(500, 150, 10)).toBe(3)
    expect(computeGridColumnCount(1000, 130, 8)).toBe(7)
  })

  it('never returns less than one column', () => {
    expect(computeGridColumnCount(0, 150, 10)).toBe(1)
    expect(computeGridColumnCount(100, 150, 10)).toBe(1)
  })
})

describe('computeVirtualRange', () => {
  it('returns a bounded list window with matching spacer metrics', () => {
    const range = computeVirtualRange({
      itemCount: 1000,
      columns: 1,
      rowHeight: 34,
      rowGap: 2,
      scrollTop: 0,
      viewportHeight: 340,
      overscanRows: 2
    })

    expect(range).toMatchObject({
      startRow: 0,
      endRow: 12,
      startIndex: 0,
      endIndex: 12,
      offsetTop: 0,
      rowCount: 1000
    })
    expect(range.totalHeight).toBe(35998)
  })

  it('advances by rows without dragging the full item list into the window', () => {
    const range = computeVirtualRange({
      itemCount: 1000,
      columns: 1,
      rowHeight: 34,
      rowGap: 2,
      scrollTop: 360,
      viewportHeight: 340,
      overscanRows: 2
    })

    expect(range.startRow).toBe(8)
    expect(range.endRow).toBe(22)
    expect(range.offsetTop).toBe(288)
  })

  it('clamps the last window to the last item', () => {
    const range = computeVirtualRange({
      itemCount: 1000,
      columns: 1,
      rowHeight: 34,
      rowGap: 2,
      scrollTop: 1_000_000,
      viewportHeight: 340,
      overscanRows: 2
    })

    expect(range.startRow).toBe(997)
    expect(range.endRow).toBe(999)
    expect(range.endIndex).toBe(999)
    expect(range.offsetTop).toBe(35892)
  })

  it('computes grid rows, gaps, and partial last rows', () => {
    const range = computeVirtualRange({
      itemCount: 1000,
      columns: 4,
      rowHeight: 100,
      rowGap: 8,
      scrollTop: 0,
      viewportHeight: 400,
      overscanRows: 1
    })

    expect(range.rowCount).toBe(250)
    expect(range.endIndex).toBe(23)
    expect(range.totalHeight).toBe(26992)

    const partial = computeVirtualRange({
      itemCount: 10,
      columns: 4,
      rowHeight: 100,
      rowGap: 8,
      scrollTop: 0,
      viewportHeight: 1000,
      overscanRows: 0
    })
    expect(partial.rowCount).toBe(3)
    expect(partial.endIndex).toBe(9)
  })

  it('returns an empty range for an empty list', () => {
    expect(
      computeVirtualRange({
        itemCount: 0,
        columns: 4,
        rowHeight: 100,
        rowGap: 8,
        scrollTop: 0,
        viewportHeight: 400
      })
    ).toMatchObject({ startRow: 0, endRow: -1, startIndex: 0, endIndex: -1, totalHeight: 0, rowCount: 0 })
  })
})
