import { describe, expect, it } from 'vitest'
import {
  computeLiveTtl,
  formatBytes,
  formatJsonText,
  formatRedisReply,
  formatTtl,
  formatUptime,
  redisTypeLabel,
  redisTypeTone
} from './redisFormat'

describe('formatTtl', () => {
  it('formats special ttl values', () => {
    expect(formatTtl(-1)).toBe('-1')
    expect(formatTtl(-2)).toBe('已过期')
    expect(formatTtl(null)).toBe('—')
  })

  it('formats durations by magnitude', () => {
    expect(formatTtl(500)).toBe('500 毫秒')
    expect(formatTtl(15000)).toBe('15 秒')
    expect(formatTtl(5 * 60 * 1000)).toBe('5 分钟')
    expect(formatTtl(3 * 3600 * 1000)).toBe('3 小时')
    expect(formatTtl(3 * 86400 * 1000)).toBe('3 天')
  })
})

describe('computeLiveTtl', () => {
  it('counts down with elapsed time', () => {
    expect(computeLiveTtl(15000, 1000, 6000)).toBe(10000)
  })

  it('clamps at zero and ignores backwards clocks', () => {
    expect(computeLiveTtl(2000, 1000, 9000)).toBe(0)
    expect(computeLiveTtl(15000, 5000, 4000)).toBe(15000)
  })

  it('passes through permanent, expired and unknown values', () => {
    expect(computeLiveTtl(-1, 0, 60000)).toBe(-1)
    expect(computeLiveTtl(-2, 0, 60000)).toBe(-2)
    expect(computeLiveTtl(null, 0, 60000)).toBe(null)
    expect(computeLiveTtl(undefined, 0, 60000)).toBe(undefined)
  })
})

describe('formatBytes', () => {
  it('formats byte sizes', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(15 * 1024 * 1024)).toBe('15 MB')
    expect(formatBytes(-1)).toBe('—')
    expect(formatBytes(null)).toBe('—')
  })
})

describe('formatUptime', () => {
  it('picks the right unit', () => {
    expect(formatUptime(30)).toBe('30 秒')
    expect(formatUptime(600)).toBe('10 分钟')
    expect(formatUptime(7200)).toBe('2 小时')
    expect(formatUptime(172800)).toBe('2 天')
    expect(formatUptime('abc')).toBe('0 秒')
  })
})

describe('formatRedisReply', () => {
  it('formats scalar replies', () => {
    expect(formatRedisReply(null)).toBe('(nil)')
    expect(formatRedisReply('OK')).toBe('"OK"')
    expect(formatRedisReply(42)).toBe('(integer) 42')
    expect(formatRedisReply('a\nb')).toBe('"a\\nb"')
  })

  it('formats arrays with indexes', () => {
    expect(formatRedisReply(['a', 2])).toBe('1) "a"\n2) (integer) 2')
    expect(formatRedisReply([])).toBe('(empty array)')
  })
})

describe('formatJsonText', () => {
  it('prettifies valid JSON objects and arrays', () => {
    expect(formatJsonText('{"a":1,"b":[2,3]}')).toBe('{\n  "a": 1,\n  "b": [\n    2,\n    3\n  ]\n}')
    expect(formatJsonText(' [1,2] ')).toBe('[\n  1,\n  2\n]')
  })

  it('returns null for non-JSON text', () => {
    expect(formatJsonText('hello')).toBeNull()
    expect(formatJsonText('{bad json')).toBeNull()
    expect(formatJsonText('')).toBeNull()
    expect(formatJsonText(null)).toBeNull()
  })
})

describe('redisType helpers', () => {
  it('maps types to labels and tones', () => {
    expect(redisTypeLabel('string')).toBe('字符串')
    expect(redisTypeLabel('zset')).toBe('有序集合')
    expect(redisTypeLabel('weird')).toBe('weird')
    expect(redisTypeTone('hash')).toBe('accent')
    expect(redisTypeTone('unknown')).toBe('muted')
  })
})
