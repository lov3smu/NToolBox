import { describe, expect, it } from 'vitest'
import {
  REDIS_DEFAULT_DB_COUNT,
  buildRedisDbNodes,
  buildRedisGroupSections,
  redisConnectionMatches,
  redisDbTotal
} from './redisSidebarModel'

function serverSections(...entries) {
  return [{ name: 'Server', entries: entries.map(([key, value]) => ({ key, value })) }]
}

describe('redisDbTotal', () => {
  it('reads the database count from the Server section', () => {
    expect(redisDbTotal(serverSections(['redis_version', '7.2.0'], ['databases', '4']))).toBe(4)
  })

  it('falls back to the default count when the value is missing or malformed', () => {
    expect(redisDbTotal(null)).toBe(REDIS_DEFAULT_DB_COUNT)
    expect(redisDbTotal([{ name: 'Keyspace' }])).toBe(REDIS_DEFAULT_DB_COUNT)
    expect(redisDbTotal(serverSections(['databases', '0']))).toBe(REDIS_DEFAULT_DB_COUNT)
    expect(redisDbTotal(serverSections(['databases', 'many']))).toBe(REDIS_DEFAULT_DB_COUNT)
  })

  it('clamps absurd counts to the protocol maximum', () => {
    expect(redisDbTotal(serverSections(['databases', '100000']))).toBe(256)
  })
})

describe('buildRedisDbNodes', () => {
  it('returns nothing while disconnected', () => {
    expect(buildRedisDbNodes({ connected: false, activeDb: 2, sections: serverSections(['databases', '4']) })).toEqual(
      []
    )
  })

  it('lists every database of the current connection', () => {
    expect(buildRedisDbNodes({ connected: true, activeDb: 1, sections: serverSections(['databases', '4']) })).toEqual([
      { db: 0 },
      { db: 1 },
      { db: 2 },
      { db: 3 }
    ])
  })

  it('appends an active database beyond the configured range', () => {
    const nodes = buildRedisDbNodes({ connected: true, activeDb: 9, sections: serverSections(['databases', '4']) })
    expect(nodes).toHaveLength(5)
    expect(nodes[4]).toEqual({ db: 9 })
  })
})

describe('redisConnectionMatches', () => {
  const connection = { name: '本地缓存', host: '127.0.0.1', port: 6380 }

  it('matches everything with an empty keyword', () => {
    expect(redisConnectionMatches(connection, '   ')).toBe(true)
  })

  it('matches name, host and port case-insensitively', () => {
    expect(redisConnectionMatches(connection, '缓存')).toBe(true)
    expect(redisConnectionMatches(connection, '127.0')).toBe(true)
    expect(redisConnectionMatches(connection, '6380')).toBe(true)
    expect(redisConnectionMatches(connection, 'nope')).toBe(false)
  })
})

describe('buildRedisGroupSections', () => {
  const connections = [
    { name: 'b-prod', host: '10.0.0.1', port: 6379, group: '生产' },
    { name: 'a-dev', host: '10.0.0.2', port: 6379, group: '开发' },
    { name: 'loose-1', host: '127.0.0.1', port: 6379, group: '' },
    { name: 'loose-2', host: '127.0.0.1', port: 6380 },
    { name: 'pad', host: '127.0.0.1', port: 6381, group: '  ' },
    { name: 'a2-dev', host: '10.0.0.3', port: 6379, group: '开发' }
  ]

  it('sorts named groups and keeps ungrouped last', () => {
    const sections = buildRedisGroupSections(connections)
    expect(sections.map((section) => section.group)).toEqual(['开发', '生产', ''])
    expect(sections[0].connections.map((item) => item.name)).toEqual(['a-dev', 'a2-dev'])
    expect(sections[2].connections.map((item) => item.name)).toEqual(['loose-1', 'loose-2', 'pad'])
  })

  it('treats missing or blank groups as ungrouped', () => {
    const sections = buildRedisGroupSections([
      { name: 'one' },
      { name: 'two', group: '   ' },
      { name: 'three', group: 'g' }
    ])
    expect(sections).toHaveLength(2)
    expect(sections[1]).toMatchObject({ group: '' })
    expect(sections[1].connections).toHaveLength(2)
  })

  it('filters inside groups and hides empty groups while searching', () => {
    const sections = buildRedisGroupSections(connections, 'loose')
    expect(sections).toHaveLength(1)
    expect(sections[0].group).toBe('')
    expect(sections[0].connections.map((item) => item.name)).toEqual(['loose-1', 'loose-2'])
  })

  it('returns an empty list for empty or invalid input', () => {
    expect(buildRedisGroupSections([])).toEqual([])
    expect(buildRedisGroupSections(null)).toEqual([])
  })
})
