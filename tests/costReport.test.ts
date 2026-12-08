import { describe, expect, it } from 'vitest'
import {
  AI_USAGE_SOURCES,
  aiUsageSourceLabel,
  buildCostReport,
  buildUsageSourceReport,
  COST_REPORT_RANGES,
  normalizeAiUsageSource,
  normalizeCostRange
} from '../src/shared/costReport'

const DAY = 86400000
const now = new Date('2026-12-04T12:00:00Z').getTime()

function session(id, overrides = {}) {
  return {
    id,
    title: `会话 ${id}`,
    workspace: '/work/project-a',
    provider: 'bailian',
    model: 'qwen-plus',
    updatedAt: now - DAY,
    usage: {
      prompt_tokens: 1000,
      completion_tokens: 500,
      total_tokens: 1500,
      calls: 2,
      costUSD: 0.01
    },
    ...overrides
  }
}

describe('costReport', () => {
  it('exposes ranges and normalizes values', () => {
    expect(COST_REPORT_RANGES.map((item) => item.value)).toEqual(['all', '30', '7'])
    expect(normalizeCostRange('7')).toBe('7')
    expect(normalizeCostRange(30)).toBe('30')
    expect(normalizeCostRange('bogus')).toBe('all')
    expect(normalizeCostRange(undefined)).toBe('all')
  })

  it('aggregates totals, workspaces and sessions', () => {
    const report = buildCostReport(
      [
        session('a'),
        session('b', {
          workspace: '/work/project-b',
          usage: { prompt_tokens: 300, completion_tokens: 200, total_tokens: 500, calls: 1, costUSD: 0.5 }
        }),
        session('c', { workspace: '', usage: { total_tokens: 0, calls: 0 } })
      ],
      { now }
    )
    expect(report.total.sessions).toBe(2)
    expect(report.total.calls).toBe(3)
    expect(report.total.totalTokens).toBe(2000)
    expect(report.total.promptTokens).toBe(1300)
    expect(report.total.completionTokens).toBe(700)
    expect(report.total.costUSD).toBe(0.51)
    expect(report.sessions.map((item) => item.id)).toEqual(['b', 'a'])
    expect(report.workspaces.map((item) => item.workspace)).toEqual(['/work/project-b', '/work/project-a'])
    expect(report.workspaces[0].sessions).toBe(1)
    expect(report.truncated).toBe(false)
  })

  it('filters by range and sorts by cost then tokens', () => {
    const recent = session('recent', {
      usage: { prompt_tokens: 10, completion_tokens: 0, total_tokens: 10, calls: 1, costUSD: 0.001 }
    })
    const old = session('old', { updatedAt: now - 20 * DAY, usage: { total_tokens: 999, calls: 5, costUSD: 1 } })
    const older = session('older', { updatedAt: now - 40 * DAY, usage: { total_tokens: 5, calls: 1, costUSD: 2 } })

    const week = buildCostReport([recent, old, older], { range: '7', now })
    expect(week.sessions.map((item) => item.id)).toEqual(['recent'])
    expect(week.total.costUSD).toBe(0.001)

    const month = buildCostReport([recent, old, older], { range: '30', now })
    expect(month.sessions.map((item) => item.id)).toEqual(['old', 'recent'])

    const all = buildCostReport([recent, old, older], { range: 'all', now })
    expect(all.sessions.map((item) => item.id)).toEqual(['older', 'old', 'recent'])
  })

  it('skips sessions without usage and caps the session list', () => {
    const empty = session('empty', { usage: {} })
    const rows = Array.from({ length: 70 }, (_, index) =>
      session(`s${index}`, {
        usage: { total_tokens: index + 1, calls: 1, costUSD: (index + 1) / 100 }
      })
    )
    const report = buildCostReport([empty, ...rows], { now })
    expect(report.total.sessions).toBe(70)
    expect(report.sessions).toHaveLength(60)
    expect(report.truncated).toBe(true)
    expect(report.sessions[0].id).toBe('s69')
    expect(report.sessions[59].id).toBe('s10')
    expect(report.total.costUSD).toBe(24.85)
  })

  it('treats missing usage fields as zero and groups empty workspace', () => {
    const report = buildCostReport([{ id: 'x', workspace: '', updatedAt: now, usage: { total_tokens: 42 } }], { now })
    expect(report.total.promptTokens).toBe(0)
    expect(report.total.completionTokens).toBe(0)
    expect(report.total.totalTokens).toBe(42)
    expect(report.workspaces[0].workspace).toBe('')
  })
})

describe('usage source report', () => {
  function event(source, overrides = {}) {
    return {
      source,
      createdAt: now - DAY,
      promptTokens: 100,
      completionTokens: 50,
      totalTokens: 150,
      calls: 1,
      costUSD: 0.01,
      ...overrides
    }
  }

  it('normalizes source values and exposes labels', () => {
    expect(AI_USAGE_SOURCES.map((item) => item.value)).toEqual([
      'chat',
      'inline',
      'recipe',
      'automation',
      'scheduled',
      'sql'
    ])
    expect(normalizeAiUsageSource('automation')).toBe('automation')
    expect(normalizeAiUsageSource('bogus')).toBe('inline')
    expect(normalizeAiUsageSource(undefined)).toBe('inline')
    expect(aiUsageSourceLabel('sql')).toBe('SQL 生成')
  })

  it('aggregates by source, filters by range and honors exclusions', () => {
    const report = buildUsageSourceReport(
      [
        event('automation', { calls: 2, costUSD: 0.3 }),
        event('automation', { promptTokens: 0, completionTokens: 0, totalTokens: 0, costUSD: 0.1 }),
        event('sql', { costUSD: 0.05 }),
        event('chat', { costUSD: 9 }),
        event('inline', { createdAt: now - 40 * DAY }),
        event('inline', { promptTokens: 0, completionTokens: 0, totalTokens: 0, calls: 0, costUSD: 0 })
      ],
      { range: '7', now, excludeSources: ['chat'] }
    )
    expect(report.sources.map((item) => item.source)).toEqual(['automation', 'sql'])
    expect(report.sources[0]).toEqual(expect.objectContaining({ events: 2, calls: 3, totalTokens: 150, costUSD: 0.4 }))
    expect(report.total.costUSD).toBe(0.45)
    expect(report.total.calls).toBe(4)
    expect(report.total.events).toBe(3)
  })

  it('returns an empty report when no events match', () => {
    const report = buildUsageSourceReport(null, { now })
    expect(report.sources).toEqual([])
    expect(report.total).toEqual({
      events: 0,
      calls: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      costUSD: 0
    })
  })
})
