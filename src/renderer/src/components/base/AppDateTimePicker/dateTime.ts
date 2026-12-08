export interface DateTimeParts {
  date: Date
  hour: number
  minute: number
  second: number
}

export interface CalendarCell {
  key: string
  date: Date
  day: number
  inMonth: boolean
  today: boolean
  selected: boolean
  disabled: boolean
}

export const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日']

export function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

export function formatDateValue(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

export function formatTimeValue(hour: number, minute: number, second = 0, withSeconds = false): string {
  const value = `${pad2(hour)}:${pad2(minute)}`
  return withSeconds ? `${value}:${pad2(second)}` : value
}

export function formatDateTimeValue(date: Date, hour: number, minute: number, second = 0, withSeconds = false): string {
  return `${formatDateValue(date)}T${formatTimeValue(hour, minute, second, withSeconds)}`
}

export function parseDate(value?: string): Date | null {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return null
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  if (
    date.getFullYear() !== Number(match[1]) ||
    date.getMonth() !== Number(match[2]) - 1 ||
    date.getDate() !== Number(match[3])
  ) {
    return null
  }
  return date
}

export function parseTime(value?: string): { hour: number; minute: number; second: number } | null {
  const match = String(value || '').match(/^(\d{2}):(\d{2})(?::(\d{2}))?/)
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  const second = Number(match[3] || 0)
  if (hour > 23 || minute > 59 || second > 59) return null
  return { hour, minute, second }
}

export function parseValue(value: string | undefined, mode: string): DateTimeParts | null {
  const text = String(value || '').trim()
  if (!text) return null
  if (mode === 'date') {
    const date = parseDate(text)
    return date ? { date, hour: 0, minute: 0, second: 0 } : null
  }
  if (mode === 'time') {
    const time = parseTime(text)
    return time ? { date: new Date(), ...time } : null
  }
  const [datePart, timePart] = text.split(/[T ]/)
  const date = parseDate(datePart)
  const time = parseTime(timePart)
  return date && time ? { date, ...time } : null
}

export function formatModelValue(parts: DateTimeParts, mode: string, withSeconds = false): string {
  if (mode === 'date') return formatDateValue(parts.date)
  if (mode === 'time') return formatTimeValue(parts.hour, parts.minute, parts.second, withSeconds)
  return formatDateTimeValue(parts.date, parts.hour, parts.minute, parts.second, withSeconds)
}

export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

export function monthCells(
  year: number,
  month: number,
  selected: Date | null,
  min?: string,
  max?: string
): CalendarCell[] {
  const first = new Date(year, month, 1)
  const offset = (first.getDay() + 6) % 7
  const start = new Date(year, month, 1 - offset)
  const today = new Date()
  const minDate = parseDate(min)
  const maxDate = parseDate(max)
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index)
    const dateValue = formatDateValue(date)
    return {
      key: dateValue,
      date,
      day: date.getDate(),
      inMonth: date.getMonth() === month,
      today: isSameDay(date, today),
      selected: Boolean(selected && isSameDay(date, selected)),
      disabled: Boolean((minDate && date < minDate) || (maxDate && date > maxDate))
    }
  })
}

export function formatDisplay(value: string | undefined, mode: string, withSeconds = false): string {
  const parsed = parseValue(value, mode)
  if (!parsed) return ''
  if (mode === 'date') return formatDateValue(parsed.date)
  if (mode === 'time') return formatTimeValue(parsed.hour, parsed.minute, parsed.second, withSeconds)
  return `${formatDateValue(parsed.date)} ${formatTimeValue(parsed.hour, parsed.minute, parsed.second, withSeconds)}`
}

export function isValueInRange(value: string, min?: string, max?: string): boolean {
  if (!value) return false
  if (min && value < min) return false
  if (max && value > max) return false
  return true
}
