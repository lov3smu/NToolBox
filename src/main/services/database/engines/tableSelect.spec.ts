import { describe, expect, it } from 'vitest'
import { buildTableSelect, isLazyColumn, lazyLengthExpression } from './tableSelect'

const quote = (value) => `"${value}"`
const dialect = { quote }

describe('buildTableSelect', () => {
  it('uses SELECT * when every column can be read directly', () => {
    const result = buildTableSelect('mysql', dialect, [
      { name: 'id', dataType: 'int' },
      { name: 'name', dataType: 'varchar' }
    ])
    expect(result.selectClause).toBe('*')
    expect(result.lazyColumns).toEqual([])
  })

  it('lists explicit fields and substitutes lengths for sqlite blob columns', () => {
    const result = buildTableSelect('sqlite', dialect, [
      { name: 'id', dataType: 'INTEGER' },
      { name: 'avatar', dataType: 'BLOB' },
      { name: 'name', dataType: 'TEXT' }
    ])
    expect(result.selectClause).toBe('"id", length("avatar") AS "avatar", "name"')
    expect(result.lazyColumns).toEqual(['avatar'])
  })

  it('uses octet_length for postgres bytea columns', () => {
    const result = buildTableSelect('postgres', dialect, [
      { name: 'id', dataType: 'integer' },
      { name: 'payload', dataType: 'bytea' }
    ])
    expect(result.selectClause).toBe('"id", octet_length("payload") AS "payload"')
    expect(result.lazyColumns).toEqual(['payload'])
  })

  it('detects lazy columns per engine', () => {
    expect(isLazyColumn('sqlite', { dataType: 'BLOB' })).toBe(true)
    expect(isLazyColumn('sqlite', { dataType: 'TEXT' })).toBe(false)
    expect(isLazyColumn('postgres', { dataType: 'BYTEA' })).toBe(true)
    expect(isLazyColumn('postgres', { dataType: 'varchar' })).toBe(false)
    expect(isLazyColumn('mysql', { dataType: 'blob' })).toBe(false)
  })

  it('builds the length expression per engine', () => {
    expect(lazyLengthExpression('postgres', '"payload"')).toBe('octet_length("payload")')
    expect(lazyLengthExpression('sqlite', '"avatar"')).toBe('length("avatar")')
  })
})
