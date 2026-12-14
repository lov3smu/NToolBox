import { describe, expect, it } from 'vitest'
import { buildRedisKeyTree, flattenRedisKeyTree, splitRedisKeySegments } from './redisKeyTree'

describe('splitRedisKeySegments', () => {
  it('按 : 与 / 拆分并忽略空段', () => {
    expect(splitRedisKeySegments('user:1:name')).toEqual(['user', '1', 'name'])
    expect(splitRedisKeySegments('a//b:/c')).toEqual(['a', 'b', 'c'])
  })

  it('无分隔符或纯分隔符时回退为原键名', () => {
    expect(splitRedisKeySegments('plain')).toEqual(['plain'])
    expect(splitRedisKeySegments('::')).toEqual(['::'])
  })
})

describe('buildRedisKeyTree', () => {
  it('生成带层级的树行', () => {
    const rows = buildRedisKeyTree([
      { key: 'user:1', type: 'string' },
      { key: 'user:2', type: 'hash' },
      { key: 'order:1', type: 'list' }
    ])
    expect(rows.map((row) => [row.label, row.depth, row.folder])).toEqual([
      ['order', 0, true],
      ['1', 1, false],
      ['user', 0, true],
      ['1', 1, false],
      ['2', 1, false]
    ])
    expect(rows[1].key).toBe('order:1')
    expect(rows[4].type).toBe('hash')
  })

  it('文件夹优先并按数字感知排序', () => {
    const rows = buildRedisKeyTree([{ key: 'item:10' }, { key: 'aaa' }, { key: 'item:2' }, { key: 'user:1' }])
    expect(rows.map((row) => row.label)).toEqual(['item', '2', '10', 'user', '1', 'aaa'])
    expect(rows[5].folder).toBe(false)
  })

  it('键名与文件夹同名时把自身键作为首个叶子保留', () => {
    const rows = buildRedisKeyTree([{ key: 'user' }, { key: 'user:1' }])
    expect(rows.map((row) => [row.label, row.depth, row.folder, row.key])).toEqual([
      ['user', 0, true, ''],
      ['user', 1, false, 'user'],
      ['1', 1, false, 'user:1']
    ])
  })

  it('忽略空键与重复键', () => {
    expect(buildRedisKeyTree(null)).toEqual([])
    const rows = buildRedisKeyTree([{ key: '' }, { key: 'a:1', type: 'string' }, { key: 'a:1', type: 'list' }])
    expect(rows.filter((row) => !row.folder)).toHaveLength(1)
    expect(rows[1].type).toBe('string')
  })
})

describe('flattenRedisKeyTree', () => {
  const rows = buildRedisKeyTree([{ key: 'user:1' }, { key: 'user:2' }, { key: 'order:1' }])

  it('默认全部展开', () => {
    expect(flattenRedisKeyTree(rows, [])).toHaveLength(5)
  })

  it('折叠文件夹隐藏其后代并保留兄弟节点', () => {
    const visible = flattenRedisKeyTree(rows, ['user'])
    expect(visible.map((row) => row.label)).toEqual(['order', '1', 'user'])
  })

  it('嵌套折叠按深度恢复显示', () => {
    const nested = buildRedisKeyTree([{ key: 'a:b:1' }, { key: 'a:c:1' }, { key: 'a:d' }])
    const visible = flattenRedisKeyTree(nested, ['a:b'])
    expect(visible.map((row) => [row.label, row.depth])).toEqual([
      ['a', 0],
      ['b', 1],
      ['c', 1],
      ['1', 2],
      ['d', 1]
    ])
  })
})
