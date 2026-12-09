import { describe, expect, it } from 'vitest'
import { formatDateValue, formatDisplay, formatModelValue, monthCells, parseValue, WEEKDAY_LABELS } from './dateTime'

describe('dateTime helpers', () => {
  it('formats and parses all supported modes', () => {
    expect(formatDateValue(new Date(2026, 11, 8))).toBe('2026-12-08')
    expect(parseValue('2026-12-08', 'date')?.date.getDate()).toBe(8)
    expect(parseValue('09:30', 'time')).toMatchObject({ hour: 9, minute: 30 })
    expect(formatModelValue({ date: new Date(2026, 11, 8), hour: 9, minute: 30 }, 'datetime')).toBe('2026-12-08T09:30')
    expect(formatDisplay('2026-12-08T09:30', 'datetime')).toBe('2026-12-08 09:30')
  })

  it('supports second precision', () => {
    expect(parseValue('09:30:45', 'time')).toMatchObject({ hour: 9, minute: 30, second: 45 })
    expect(formatModelValue({ date: new Date(2026, 11, 8), hour: 9, minute: 30, second: 45 }, 'time', true)).toBe(
      '09:30:45'
    )
    expect(formatModelValue({ date: new Date(2026, 11, 8), hour: 9, minute: 30, second: 45 }, 'datetime', true)).toBe(
      '2026-12-08T09:30:45'
    )
    expect(formatDisplay('2026-12-08 09:30:45', 'datetime', true)).toBe('2026-12-08 09:30:45')
  })

  it('builds a Monday-first calendar grid with selected and today flags', () => {
    const cells = monthCells(2026, 11, new Date(2026, 11, 8))
    expect(cells).toHaveLength(42)
    expect(WEEKDAY_LABELS).toHaveLength(7)
    expect(cells.find((cell) => cell.selected)?.day).toBe(8)
    expect(cells.some((cell) => cell.today)).toBe(true)
  })
})
