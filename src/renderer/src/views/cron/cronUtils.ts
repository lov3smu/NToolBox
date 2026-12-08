export const WEEK_ALIASES = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 }
export const MONTH_ALIASES = {
  JAN: 1,
  FEB: 2,
  MAR: 3,
  APR: 4,
  MAY: 5,
  JUN: 6,
  JUL: 7,
  AUG: 8,
  SEP: 9,
  OCT: 10,
  NOV: 11,
  DEC: 12
}

export function parseValueToken(token, aliases) {
  if (token == null) return null
  const value = String(token).trim().toUpperCase()
  if (/^\d+$/.test(value)) return Number(value)
  if (aliases && Object.prototype.hasOwnProperty.call(aliases, value)) return aliases[value]
  return null
}
