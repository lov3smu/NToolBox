import { describe, it, expect } from 'vitest'
import {
  ACTIVITY_DEFAULT_LIMIT,
  ACTIVITY_EVENT_KINDS,
  ACTIVITY_KINDS,
  ACTIVITY_MAX_LIMIT,
  activitySince,
  normalizeActivityEvent,
  normalizeActivityKinds,
  normalizeActivityLimit,
  normalizeActivityRange,
  sortActivityItems
} from '../src/shared/activity.js'

describe('activity timeline contract', () => {
  it('normalizes kinds with fallback to all', () => {
    expect(normalizeActivityKinds(['query', 'upload'])).toEqual(['query', 'upload'])
    expect(normalizeActivityKinds(['unknown'])).toEqual([...ACTIVITY_KINDS])
    expect(normalizeActivityKinds('query')).toEqual([...ACTIVITY_KINDS])
    expect(normalizeActivityKinds([])).toEqual([...ACTIVITY_KINDS])
  })

  it('resolves ranges to a cutoff timestamp', () => {
    const now = new Date('2026-11-25T12:00:00Z').getTime()
    expect(normalizeActivityRange('7d')).toBe('7d')
    expect(normalizeActivityRange('bogus')).toBe('7d')
    expect(activitySince('24h', now)).toBe(now - 24 * 3600 * 1000)
    expect(activitySince('all', now)).toBe(0)
  })

  it('clamps limits', () => {
    expect(normalizeActivityLimit(0)).toBe(ACTIVITY_DEFAULT_LIMIT)
    expect(normalizeActivityLimit('30')).toBe(30)
    expect(normalizeActivityLimit(9999)).toBe(ACTIVITY_MAX_LIMIT)
  })

  it('sorts newest first and breaks ties by id', () => {
    const items = [
      { id: 'a', ts: 100 },
      { id: 'c', ts: 300 },
      { id: 'b', ts: 300 }
    ]
    expect(sortActivityItems(items).map((item) => item.id)).toEqual(['c', 'b', 'a'])
  })

  it('normalizes recorded http/template events', () => {
    expect(ACTIVITY_EVENT_KINDS).toEqual(['http', 'template', 'clipboard'])
    expect(normalizeActivityEvent(null)).toBeNull()
    expect(normalizeActivityEvent({ kind: 'query', title: 'x' })).toBeNull()
    expect(normalizeActivityEvent({ kind: 'http', title: '   ' })).toBeNull()

    const event = normalizeActivityEvent({
      kind: 'http',
      title: `GET https://example.com/${'a'.repeat(300)}`,
      body: 'b'.repeat(600),
      route: '/http-client',
      refId: 42,
      status: 'failed',
      duration: 12.7,
      ts: 1000
    })
    expect(event.kind).toBe('http')
    expect(event.title).toHaveLength(200)
    expect(event.body).toHaveLength(500)
    expect(event.route).toBe('/http-client')
    expect(event.refId).toBe('42')
    expect(event.status).toBe('failed')
    expect(event.duration).toBe(12)
    expect(event.ts).toBe(1000)

    const fallback = normalizeActivityEvent({ kind: 'template', title: 'SQL 优化', status: 'weird' })
    expect(fallback.status).toBe('success')
    expect(fallback.duration).toBe(0)
    expect(fallback.ts).toBeGreaterThan(0)
  })
})
