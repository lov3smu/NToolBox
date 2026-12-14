import { describe, expect, it } from 'vitest'
import {
  buildRedisScanArgs,
  DEFAULT_REDIS_CONNECT_TIMEOUT,
  DEFAULT_REDIS_SCAN_COUNT,
  isRedisReadCommand,
  normalizeRedisConnection,
  normalizeRedisConnections,
  normalizeRedisDb,
  normalizeRedisPort,
  normalizeRedisScanCount,
  splitRedisCommandLine
} from './redisClient'

describe('normalizeRedisPort / normalizeRedisDb', () => {
  it('clamps values into the valid range', () => {
    expect(normalizeRedisPort(6380)).toBe(6380)
    expect(normalizeRedisPort('6379')).toBe(6379)
    expect(normalizeRedisPort(0)).toBe(6379)
    expect(normalizeRedisPort(70000)).toBe(65535)
    expect(normalizeRedisDb(3)).toBe(3)
    expect(normalizeRedisDb(-2)).toBe(0)
    expect(normalizeRedisDb(999)).toBe(255)
  })
})

describe('normalizeRedisScanCount', () => {
  it('keeps preset counts and clamps others', () => {
    expect(normalizeRedisScanCount(500)).toBe(500)
    expect(normalizeRedisScanCount(777)).toBe(777)
    expect(normalizeRedisScanCount(5)).toBe(10)
    expect(normalizeRedisScanCount('abc')).toBe(DEFAULT_REDIS_SCAN_COUNT)
  })
})

describe('normalizeRedisConnection', () => {
  it('fills defaults for a sparse record', () => {
    const connection = normalizeRedisConnection({ name: ' local ', password: 'secret' })
    expect(connection.name).toBe('local')
    expect(connection.host).toBe('localhost')
    expect(connection.port).toBe(6379)
    expect(connection.db).toBe(0)
    expect(connection.savePassword).toBe(true)
    expect(connection.connectTimeout).toBe(DEFAULT_REDIS_CONNECT_TIMEOUT)
    expect(connection.tls.enabled).toBe(false)
    expect(connection.ssh.port).toBe(22)
  })

  it('keeps explicit security flags', () => {
    const connection = normalizeRedisConnection({
      name: 'prod',
      readOnly: true,
      autoConnect: true,
      tls: { enabled: true, verify: false },
      ssh: { enabled: true, host: 'jump', user: 'ops', keyPath: '/k' }
    })
    expect(connection.readOnly).toBe(true)
    expect(connection.autoConnect).toBe(true)
    expect(connection.tls).toEqual({ enabled: true, verify: false })
    expect(connection.ssh.enabled).toBe(true)
    expect(connection.ssh.host).toBe('jump')
  })
})

describe('normalizeRedisConnections', () => {
  it('drops nameless and duplicate connections', () => {
    const list = normalizeRedisConnections([{ name: 'a', port: 6379 }, { name: 'a', port: 6380 }, { name: '' }, null])
    expect(list.map((item) => item.name)).toEqual(['a'])
  })

  it('tolerates non-array input', () => {
    expect(normalizeRedisConnections(undefined)).toEqual([])
    expect(normalizeRedisConnections({})).toEqual([])
  })
})

describe('buildRedisScanArgs', () => {
  it('omits empty pattern and invalid type', () => {
    expect(buildRedisScanArgs()).toEqual(['SCAN', '0', 'COUNT', String(DEFAULT_REDIS_SCAN_COUNT)])
    expect(buildRedisScanArgs({ pattern: '*', type: 'nope', count: 100 })).toEqual(['SCAN', '0', 'COUNT', '100'])
  })

  it('adds MATCH and TYPE when provided', () => {
    expect(buildRedisScanArgs({ cursor: '42', pattern: 'user:*', type: 'HASH', count: 500 })).toEqual([
      'SCAN',
      '42',
      'MATCH',
      'user:*',
      'TYPE',
      'hash',
      'COUNT',
      '500'
    ])
  })
})

describe('splitRedisCommandLine', () => {
  it('splits plain commands', () => {
    expect(splitRedisCommandLine('  SET  key   value ')).toEqual(['SET', 'key', 'value'])
    expect(splitRedisCommandLine('')).toEqual([])
  })

  it('keeps quoted segments and escapes', () => {
    expect(splitRedisCommandLine(`SET greeting "hello world"`)).toEqual(['SET', 'greeting', 'hello world'])
    expect(splitRedisCommandLine(`SET k 'a b'`)).toEqual(['SET', 'k', 'a b'])
    expect(splitRedisCommandLine(`SET k "line\\nbreak"`)).toEqual(['SET', 'k', 'line\nbreak'])
    expect(splitRedisCommandLine(`SET k ""`)).toEqual(['SET', 'k', ''])
  })

  it('treats an unterminated quote as a token', () => {
    expect(splitRedisCommandLine('SET k "unfinished')).toEqual(['SET', 'k', 'unfinished'])
  })
})

describe('isRedisReadCommand', () => {
  it('allows common reads', () => {
    expect(isRedisReadCommand(['GET', 'k'])).toBe(true)
    expect(isRedisReadCommand(['scan', '0'])).toBe(true)
    expect(isRedisReadCommand(['HGETALL', 'h'])).toBe(true)
    expect(isRedisReadCommand(['INFO'])).toBe(true)
    expect(isRedisReadCommand(['CONFIG', 'GET', 'maxmemory'])).toBe(true)
    expect(isRedisReadCommand(['SLOWLOG', 'GET'])).toBe(true)
  })

  it('rejects writes and unknown commands', () => {
    expect(isRedisReadCommand(['SET', 'k', 'v'])).toBe(false)
    expect(isRedisReadCommand(['DEL', 'k'])).toBe(false)
    expect(isRedisReadCommand(['FLUSHALL'])).toBe(false)
    expect(isRedisReadCommand(['EVAL', 'return 1'])).toBe(false)
    expect(isRedisReadCommand(['CONFIG', 'SET', 'a', 'b'])).toBe(false)
    expect(isRedisReadCommand(['CLIENT', 'KILL', 'ID', '1'])).toBe(false)
    expect(isRedisReadCommand(['SOMETHING'])).toBe(false)
    expect(isRedisReadCommand([])).toBe(false)
  })
})
