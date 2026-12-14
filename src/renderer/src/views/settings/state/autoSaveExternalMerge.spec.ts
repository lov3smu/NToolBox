import { describe, expect, it } from 'vitest'
import { getMergePathValue, mergeAutoSaveConfig, sameMergeValue } from './autoSaveExternalMerge'
import type { AutoSaveMergeEntry } from './autoSaveExternalMerge'

function createEntry(
  path: string[],
  external: (_config: any) => any,
  applied: Array<[string, any]>,
  arrayKey?: AutoSaveMergeEntry['arrayKey'],
  arrayMax?: number
) {
  return {
    path,
    arrayKey,
    arrayMax,
    external,
    apply: (value) => applied.push([path.join('.'), value])
  } satisfies AutoSaveMergeEntry
}

describe('mergeAutoSaveConfig', () => {
  it('applies external changes only where the local value still matches the baseline', () => {
    const applied: Array<[string, any]> = []
    const entries = [
      createEntry(['a'], (config) => config.a, applied),
      createEntry(['b', 'c'], (config) => config.b.c, applied),
      createEntry(['d'], (config) => config.d, applied)
    ]
    const baseline = { a: 1, b: { c: 2 }, d: 4 }
    const local = { a: 1, b: { c: 9 }, d: 4 }
    const config = { a: 5, b: { c: 3 }, d: 4 }

    const result = mergeAutoSaveConfig({ baseline, local, entries, config })

    expect(applied).toEqual([['a', 5]])
    expect(result.conflicts).toEqual([['b', 'c']])
    expect(result.externalPayload).toEqual({ a: 5, b: { c: 3 }, d: 4 })
  })

  it('keeps local edits without reporting a conflict when the external value is unchanged', () => {
    const applied: Array<[string, any]> = []
    const entries = [createEntry(['value'], (config) => config.value, applied)]

    const result = mergeAutoSaveConfig({
      baseline: { value: 1 },
      local: { value: 2 },
      entries,
      config: { value: 1 }
    })

    expect(applied).toEqual([])
    expect(result.conflicts).toEqual([])
    expect(result.externalPayload).toEqual({ value: 1 })
  })

  it('does not apply or conflict when local and external converge on the same value', () => {
    const applied: Array<[string, any]> = []
    const entries = [createEntry(['value'], (config) => config.value, applied)]

    const result = mergeAutoSaveConfig({
      baseline: { value: 1 },
      local: { value: 2 },
      entries,
      config: { value: 2 }
    })

    expect(applied).toEqual([])
    expect(result.conflicts).toEqual([])
    expect(result.externalPayload).toEqual({ value: 2 })
  })

  it('compares nested objects and arrays by content', () => {
    expect(sameMergeValue([{ a: 1 }, { b: [2, 3] }], [{ a: 1 }, { b: [2, 3] }])).toBe(true)
    expect(sameMergeValue({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true)
    expect(sameMergeValue({ a: 1 }, { a: 1, b: 2 })).toBe(false)
    expect(getMergePathValue({ a: [{ b: 3 }] }, ['a'])).toEqual([{ b: 3 }])
    expect(getMergePathValue(undefined, ['a', 'b'])).toBeUndefined()
  })

  it('merges disjoint array element changes and keeps local order', () => {
    const applied: Array<[string, any]> = []
    const entries = [
      createEntry(['list'], (config) => config.list, applied, 'value'),
      createEntry(
        ['items'],
        (config) => config.items,
        applied,
        (item) => String(item?.name ?? '')
      )
    ]
    const baseline = { list: ['a', 'b'], items: [{ name: 'x', value: 1 }] }
    const local = { list: ['a', 'c'], items: [{ name: 'x', value: 10 }] }
    const config = {
      list: ['a', 'b', 'd'],
      items: [
        { name: 'x', value: 10 },
        { name: 'y', value: 2 }
      ]
    }

    const result = mergeAutoSaveConfig({ baseline, local, entries, config })

    expect(applied).toEqual([
      ['list', ['a', 'c', 'd']],
      [
        'items',
        [
          { name: 'x', value: 10 },
          { name: 'y', value: 2 }
        ]
      ]
    ])
    expect(result.conflicts).toEqual([])
    expect(result.externalPayload).toEqual(config)
  })

  it('keeps the local element on an overlapping array item and reports the item path', () => {
    const applied: Array<[string, any]> = []
    const entries = [
      createEntry(
        ['items'],
        (config) => config.items,
        applied,
        (item) => String(item?.name ?? '')
      )
    ]
    const result = mergeAutoSaveConfig({
      baseline: { items: [{ name: 'x', value: 1 }] },
      local: { items: [{ name: 'x', value: 2 }] },
      entries,
      config: { items: [{ name: 'x', value: 3 }] }
    })

    expect(applied).toEqual([])
    expect(result.conflicts).toEqual([['items', 'x']])
    expect(result.externalPayload).toEqual({ items: [{ name: 'x', value: 3 }] })
  })

  it('falls back to keeping the local array when element identities are invalid', () => {
    const applied: Array<[string, any]> = []
    const entries = [createEntry(['list'], (config) => config.list, applied, 'value')]
    const result = mergeAutoSaveConfig({
      baseline: { list: ['a'] },
      local: { list: ['x', 'x'] },
      entries,
      config: { list: ['b'] }
    })

    expect(applied).toEqual([])
    expect(result.conflicts).toEqual([['list']])
  })

  it('falls back to the local array when a keyed merge would exceed the field limit', () => {
    const applied: Array<[string, any]> = []
    const entries = [createEntry(['list'], (config) => config.list, applied, 'value', 2)]
    const result = mergeAutoSaveConfig({
      baseline: { list: ['a'] },
      local: { list: ['a', 'b'] },
      entries,
      config: { list: ['a', 'c'] }
    })

    expect(applied).toEqual([])
    expect(result.conflicts).toEqual([['list']])
  })
})
