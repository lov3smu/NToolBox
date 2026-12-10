import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { isPackaged: false, getPath: () => '/tmp' }
}))

vi.mock('../../utils/index', () => ({
  log: { info: () => {}, warn: () => {}, error: () => {} }
}))

const { buildWhereClause } = await import('./index')

const columns = [{ name: 'status' }, { name: 'name' }, { name: 'amount' }]

function expectWhere(result) {
  expect(result.whereSql.startsWith(' WHERE ')).toBe(true)
  return result.whereSql.slice(' WHERE '.length)
}

describe('buildWhereClause', () => {
  it('combines filters with per-condition AND/OR in top-to-bottom order', () => {
    const result = buildWhereClause(columns, {
      filters: [
        { field: 'status', operator: '=', value: 1 },
        { field: 'name', operator: 'LIKE', value: '%foo%', connector: 'OR' },
        { field: 'amount', operator: '>', value: 10, connector: 'AND' }
      ]
    })

    expect(expectWhere(result)).toBe('((`status` = ? OR CAST(`name` AS CHAR) LIKE ?) AND `amount` > ?)')
    expect(result.params).toEqual([1, '%foo%', 10])
  })

  it('falls back to the legacy logic option when connectors are absent', () => {
    const result = buildWhereClause(columns, {
      logic: 'OR',
      filters: [
        { field: 'status', operator: '=', value: 1 },
        { field: 'name', operator: 'LIKE', value: '%foo%' }
      ]
    })

    expect(expectWhere(result)).toBe('(`status` = ? OR CAST(`name` AS CHAR) LIKE ?)')
  })

  it('always ANDs the table search with the filter group', () => {
    const result = buildWhereClause(columns, {
      filters: [{ field: 'status', operator: '=', value: 1 }],
      search: 'foo'
    })

    expect(expectWhere(result)).toBe(
      '(`status` = ? AND (CAST(`status` AS CHAR) LIKE ? OR CAST(`name` AS CHAR) LIKE ? OR CAST(`amount` AS CHAR) LIKE ?))'
    )
    expect(result.params).toEqual([1, '%foo%', '%foo%', '%foo%'])
  })

  it('supports search without filters and rejects unknown filter fields', () => {
    const searchOnly = buildWhereClause(columns, { search: 'foo' })
    expect(searchOnly.whereSql).toContain('CAST(`name` AS CHAR) LIKE ?')

    expect(() => buildWhereClause(columns, { filters: [{ field: 'missing', operator: '=', value: 1 }] })).toThrow(
      '无效的筛选字段'
    )
  })

  it('builds nested filter groups with parentheses', () => {
    const result = buildWhereClause(columns, {
      filters: [
        { field: 'status', operator: '=', value: 1 },
        {
          connector: 'OR',
          children: [
            { field: 'name', operator: 'LIKE', value: '%a%' },
            { field: 'amount', operator: '>', value: 10, connector: 'AND' }
          ]
        }
      ]
    })

    expect(expectWhere(result)).toBe('(`status` = ? OR (CAST(`name` AS CHAR) LIKE ? AND `amount` > ?))')
    expect(result.params).toEqual([1, '%a%', 10])
  })

  it('ignores empty groups and validates fields inside groups', () => {
    const emptyGroup = buildWhereClause(columns, {
      filters: [
        { field: 'status', operator: '=', value: 1 },
        { connector: 'OR', children: [] }
      ]
    })
    expect(expectWhere(emptyGroup)).toBe('`status` = ?')

    expect(() =>
      buildWhereClause(columns, {
        filters: [{ children: [{ field: 'missing', operator: '=', value: 1 }] }]
      })
    ).toThrow('无效的筛选字段')
  })

  it('rejects excessively nested filter groups', () => {
    let node: any = { field: 'status', operator: '=', value: 1 }
    for (let index = 0; index < 7; index += 1) node = { children: [node] }

    expect(() => buildWhereClause(columns, { filters: [node] })).toThrow('筛选分组嵌套层级过深')
  })

  it('combines search with nested groups using AND', () => {
    const result = buildWhereClause(columns, {
      filters: [{ children: [{ field: 'status', operator: '=', value: 1 }] }],
      search: 'foo'
    })

    expect(result.params).toEqual([1, '%foo%', '%foo%', '%foo%'])
    expect(expectWhere(result)).toContain('`status` = ?')
    expect(expectWhere(result)).toContain('AND (')
  })
})
