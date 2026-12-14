import { describe, expect, it } from 'vitest'
import { applyLiveSessions, buildLiveSessionMap, resolveLiveDb } from './redisConnectionsModel'

describe('buildLiveSessionMap', () => {
  it('collects live sessions from the main process snapshot', () => {
    const map = buildLiveSessionMap({
      success: true,
      sessions: [
        { name: 'local', db: 5 },
        { name: 'staging', db: '4' }
      ]
    })
    expect([...map.keys()]).toEqual(['local', 'staging'])
    expect(resolveLiveDb(map, 'local')).toBe(5)
    expect(resolveLiveDb(map, 'staging')).toBe(0)
  })

  it('ignores malformed session entries', () => {
    const map = buildLiveSessionMap({ success: true, sessions: [null, {}, { name: '' }, { name: 'ok' }] })
    expect([...map.keys()]).toEqual(['ok'])
  })

  it('trusts an empty successful snapshot over stale renderer state', () => {
    const map = buildLiveSessionMap({ success: true, sessions: [] }, [{ name: 'local', active: true }])
    expect(map.size).toBe(0)
  })

  it('falls back to the previous renderer state when the IPC is unavailable', () => {
    const map = buildLiveSessionMap({ success: false, sessions: [] }, [
      { name: 'local', active: true },
      { name: 'offline', active: false }
    ])
    expect([...map.keys()]).toEqual(['local'])
    expect(resolveLiveDb(map, 'local')).toBeNull()
  })
})

describe('applyLiveSessions', () => {
  it('marks saved connections active only when a live session exists', () => {
    const merged = applyLiveSessions(
      [
        { name: 'local', host: '127.0.0.1', port: 6379 },
        { name: 'remote', host: '10.0.0.2', port: 6379 }
      ],
      new Map([['local', { name: 'local', db: 2 }]])
    )
    expect(merged.map((item) => [item.name, item.active])).toEqual([
      ['local', true],
      ['remote', false]
    ])
    expect(merged[0].port).toBe(6379)
  })

  it('returns an empty list for missing config data', () => {
    expect(applyLiveSessions(null, new Map())).toEqual([])
  })
})

describe('resolveLiveDb', () => {
  it('returns null when the session has no db record', () => {
    expect(resolveLiveDb(new Map(), 'local')).toBeNull()
    expect(resolveLiveDb(new Map([['local', { name: 'local' }]]), 'local')).toBeNull()
    expect(resolveLiveDb(null, 'local')).toBeNull()
  })
})
