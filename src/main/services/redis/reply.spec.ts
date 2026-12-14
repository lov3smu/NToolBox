import { describe, expect, it } from 'vitest'
import { normalizeRedisReply, parseRedisInfo } from './reply'

describe('normalizeRedisReply', () => {
  it('converts buffers and bigints recursively', () => {
    const reply = normalizeRedisReply([Buffer.from('a'), [Buffer.from('b')], 10n])
    expect(reply).toEqual(['a', ['b'], 10])
  })

  it('keeps null and plain values', () => {
    expect(normalizeRedisReply(null)).toBeNull()
    expect(normalizeRedisReply('ok')).toBe('ok')
    expect(normalizeRedisReply(3)).toBe(3)
  })

  it('walks plain objects', () => {
    expect(normalizeRedisReply({ key: Buffer.from('x'), n: 1 })).toEqual({ key: 'x', n: 1 })
  })
})

describe('parseRedisInfo', () => {
  const sample = [
    '# Server',
    'redis_version:7.2.0',
    'os:Linux',
    '',
    '# Clients',
    'connected_clients:1',
    'no-colon-line'
  ].join('\r\n')

  it('splits sections and entries', () => {
    const sections = parseRedisInfo(sample)
    expect(sections.map((section) => section.name)).toEqual(['Server', 'Clients'])
    expect(sections[0].entries).toEqual([
      { key: 'redis_version', value: '7.2.0' },
      { key: 'os', value: 'Linux' }
    ])
    expect(sections[1].entries).toEqual([{ key: 'connected_clients', value: '1' }])
  })

  it('tolerates empty input', () => {
    expect(parseRedisInfo('')).toEqual([])
    expect(parseRedisInfo(undefined)).toEqual([])
  })

  it('collects entries without a section header', () => {
    expect(parseRedisInfo('a:1')).toEqual([{ name: 'General', entries: [{ key: 'a', value: '1' }] }])
  })
})
