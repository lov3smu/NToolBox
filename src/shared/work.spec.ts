import { describe, expect, it } from 'vitest'
import {
  WORK_LIMITS,
  normalizeWorkQuery,
  normalizeWorkStatus,
  normalizeWorkSummary,
  normalizeWorkTrigger
} from './work'

describe('work model', () => {
  it('maps source statuses to canonical work statuses', () => {
    expect(normalizeWorkStatus('success')).toBe('completed')
    expect(normalizeWorkStatus('error')).toBe('failed')
    expect(normalizeWorkStatus('pending')).toBe('ready')
    expect(normalizeWorkStatus('running')).toBe('running')
    expect(normalizeWorkStatus('unknown')).toBe('draft')
    expect(normalizeWorkTrigger('schedule')).toBe('schedule')
    expect(normalizeWorkTrigger('nope')).toBe('manual')
  })

  it('normalizes a work summary', () => {
    const summary = normalizeWorkSummary({
      source: 'chat',
      sourceId: 's1',
      title: '  ',
      status: 'success',
      trigger: 'manual',
      workspace: '/tmp/project',
      updatedAt: 100
    })
    expect(summary).toMatchObject({
      id: 'chat:s1',
      source: 'chat',
      title: '未命名任务',
      status: 'completed',
      workspace: '/tmp/project',
      updatedAt: 100
    })
    expect(normalizeWorkSummary({ source: 'bad', sourceId: 'x' })).toBeNull()
    expect(normalizeWorkSummary({ source: 'chat', sourceId: '' })).toBeNull()
  })

  it('normalizes query limits and source filters', () => {
    expect(normalizeWorkQuery({ limit: 999, source: 'automation' })).toEqual({
      limit: WORK_LIMITS.limitMax,
      offset: 0,
      source: 'automation'
    })
    expect(normalizeWorkQuery({ limit: -1, source: 'bad' })).toEqual({
      limit: WORK_LIMITS.limitDefault,
      offset: 0,
      source: ''
    })
    expect(normalizeWorkQuery({ limit: 5, offset: 12, source: 'chat' })).toEqual({
      limit: 5,
      offset: 12,
      source: 'chat'
    })
  })
})
