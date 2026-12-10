import { describe, expect, it } from 'vitest'
import {
  cloneFilterTree,
  collectInvalidConditions,
  countFilterConditions,
  createFilterCondition,
  createFilterGroup,
  fieldFilterCount,
  findConditionByField,
  formatFilterTreeExpression,
  normalizeFilterTree,
  pruneEmptyGroups,
  removeConditionsByField,
  serializeFilterTree
} from './filterTree'

describe('filterTree operations', () => {
  it('creates conditions and groups with default connectors', () => {
    expect(createFilterCondition('name', 'LIKE')).toEqual({
      field: 'name',
      operator: 'LIKE',
      value: '',
      connector: 'AND'
    })
    expect(createFilterGroup('OR')).toEqual({ connector: 'OR', children: [] })
  })

  it('normalizes legacy nodes and ensures group children arrays', () => {
    const nodes: any = [{ field: 'a', operator: '=' }, { field: 'b', operator: '=' }, { children: [] }]
    normalizeFilterTree(nodes)
    expect(nodes[0].connector).toBe('AND')
    expect(nodes[1].connector).toBe('AND')
    expect(nodes[2].connector).toBe('AND')
    expect(nodes[2].children).toEqual([])
  })

  it('clones deeply so nested edits do not leak', () => {
    const source = [{ children: [{ field: 'a', operator: '=', value: '1', connector: 'AND' }], connector: 'AND' }]
    const clone = cloneFilterTree(source)
    ;(clone[0] as any).children[0].value = '2'
    expect((source[0] as any).children[0].value).toBe('1')
  })

  it('counts and locates conditions across nested groups', () => {
    const tree = [
      { field: 'a', operator: '=', value: '1', connector: 'AND' },
      {
        connector: 'OR',
        children: [
          { field: 'b', operator: '=', value: '2', connector: 'AND' },
          { field: 'b', operator: '>', value: '3', connector: 'OR' }
        ]
      }
    ] as any[]
    expect(countFilterConditions(tree)).toBe(3)
    expect(fieldFilterCount(tree, 'b')).toBe(2)
    expect(fieldFilterCount(tree, 'missing')).toBe(0)
    expect(findConditionByField(tree, 'b')?.operator).toBe('>')
    expect(findConditionByField(tree, 'a')?.value).toBe('1')
  })

  it('removes field conditions recursively and prunes emptied groups', () => {
    const tree = [
      { field: 'a', operator: '=', value: '1', connector: 'AND' },
      {
        connector: 'OR',
        children: [{ field: 'b', operator: '=', value: '2', connector: 'AND' }]
      }
    ] as any[]
    const remaining = removeConditionsByField(tree, 'b')
    expect(remaining).toHaveLength(1)
    expect((remaining[0] as any).field).toBe('a')
    expect(
      pruneEmptyGroups([
        { connector: 'AND', children: [] },
        { connector: 'AND', children: [{ children: [] }] }
      ])
    ).toEqual([])
  })

  it('collects conditions with missing fields or values', () => {
    const tree = [
      { field: '', operator: '=', value: '', connector: 'AND' },
      { field: 'a', operator: '=', value: '', connector: 'AND' },
      { field: 'b', operator: 'IS NULL', value: '', connector: 'AND' },
      { connector: 'AND', children: [{ field: 'c', operator: 'LIKE', value: '%x%', connector: 'AND' }] }
    ] as any[]
    const invalid = collectInvalidConditions(tree)
    expect(invalid).toHaveLength(2)
    expect(invalid[0].field).toBe('')
    expect(invalid[1].field).toBe('a')
  })

  it('serializes nested trees, normalizes BETWEEN and drops empty groups', () => {
    const tree = [
      { field: 'a', operator: '=', value: '1', connector: 'AND' },
      { field: 'skip', operator: '', value: 'x', connector: 'OR' },
      {
        connector: 'OR',
        children: [
          { field: 'b', operator: 'BETWEEN', value: '1, 9', connector: 'AND' },
          { connector: 'AND', children: [] }
        ]
      },
      { connector: 'AND', children: [{ field: 'c', operator: '=', value: '3', connector: 'AND' }] }
    ] as any[]
    expect(serializeFilterTree(tree)).toEqual([
      { field: 'a', operator: '=', value: '1', connector: 'AND' },
      { connector: 'OR', children: [{ field: 'b', operator: 'BETWEEN', value: ['1', '9'], connector: 'AND' }] },
      { connector: 'AND', children: [{ field: 'c', operator: '=', value: '3', connector: 'AND' }] }
    ])
  })

  it('formats an expression preview with nested parentheses', () => {
    const tree = [
      { field: 'a', operator: '=', value: '1', connector: 'AND' },
      {
        connector: 'OR',
        children: [
          { field: 'b', operator: '=', value: '2', connector: 'AND' },
          { field: 'c', operator: '=', value: '3', connector: 'OR' }
        ]
      }
    ] as any[]
    const text = formatFilterTreeExpression(tree, {
      andText: '且',
      orText: '或',
      describe: (condition) => `${condition.field}=${condition.value}`
    })
    expect(text).toBe('(a=1 或 (b=2 或 c=3))')
  })
})
