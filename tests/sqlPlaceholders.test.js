import { describe, expect, it } from 'vitest'
import { convertQuestionMarksToDollar, inlineSqlParameters } from '../src/shared/sqlPlaceholders.js'

describe('sql placeholders', () => {
  it('converts question marks to numbered pg placeholders', () => {
    expect(convertQuestionMarksToDollar('SELECT * FROM t WHERE a = ? AND b = ?')).toBe(
      'SELECT * FROM t WHERE a = $1 AND b = $2'
    )
  })

  it('keeps jsonb ?| and ?& operators intact', () => {
    expect(convertQuestionMarksToDollar(`SELECT data ?| array['a'] FROM t WHERE id = ?`)).toBe(
      `SELECT data ?| array['a'] FROM t WHERE id = $1`
    )
    expect(convertQuestionMarksToDollar(`SELECT data ?& array['a'] FROM t WHERE id = ? AND name = ?`)).toBe(
      `SELECT data ?& array['a'] FROM t WHERE id = $1 AND name = $2`
    )
  })

  it('skips question marks inside strings, comments and dollar quotes', () => {
    const sql = `SELECT '?' AS q, "col?umn" /* ? */, $$?$$, $tag$?$tag$ FROM t -- ?\nWHERE id = ?`
    expect(convertQuestionMarksToDollar(sql)).toBe(
      `SELECT '?' AS q, "col?umn" /* ? */, $$?$$, $tag$?$tag$ FROM t -- ?\nWHERE id = $1`
    )
  })

  it('inlines both question marks and numbered placeholders for previews', () => {
    expect(inlineSqlParameters('SELECT * FROM t WHERE a = ? AND b = $2', [1, 'x'])).toBe(
      "SELECT * FROM t WHERE a = 1 AND b = 'x'"
    )
  })
})
