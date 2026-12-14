import { describe, expect, it } from 'vitest'
import {
  WORK_OUTPUT_LIMITS,
  buildWorkOutputExcerpt,
  normalizeWorkOutput,
  normalizeWorkOutputSearch,
  normalizeWorkOutputSummary
} from './workOutputs'

describe('work output normalization', () => {
  it('normalizes content, title, excerpt and files', () => {
    const output = normalizeWorkOutput({
      source: 'agent-task',
      sourceId: 'task-1',
      runId: 'run-1',
      status: 'completed',
      title: '  部署报告  ',
      content: '第一行\r\n  第二行  ',
      files: [' /tmp/a.txt ', { path: '/tmp/b.txt' }, '/tmp/a.txt', ''],
      workspace: '/tmp/project'
    })
    expect(output).not.toBeNull()
    expect(output.title).toBe('部署报告')
    expect(output.content).toBe('第一行\n  第二行  ')
    expect(output.excerpt).toBe('第一行 第二行')
    expect(output.files).toEqual(['/tmp/a.txt', '/tmp/b.txt'])
    expect(output.kind).toBe('mixed')
    expect(output.source).toBe('agent-task')
  })

  it('derives title and kind when omitted', () => {
    const output = normalizeWorkOutput({
      source: 'chat-run',
      sourceId: 'session-1',
      runId: 'run-2',
      status: 'failed',
      content: '\n 仅文件产物 '
    })
    expect(output?.title).toBe('仅文件产物')
    expect(output?.kind).toBe('text')
    const fileOnly = normalizeWorkOutput({
      source: 'automation-run',
      status: 'completed',
      files: ['/tmp/result.csv']
    })
    expect(fileOnly?.kind).toBe('file')
    expect(fileOnly?.title).toBe('/tmp/result.csv')
  })

  it('rejects unknown source or status and empty payloads', () => {
    expect(normalizeWorkOutput({ source: 'unknown', status: 'completed', content: 'x' })).toBeNull()
    expect(normalizeWorkOutput({ source: 'agent-task', status: 'done', content: 'x' })).toBeNull()
    expect(normalizeWorkOutput({ source: 'agent-task', status: 'completed', content: '   ' })).toBeNull()
    expect(normalizeWorkOutput(null)).toBeNull()
    expect(
      normalizeWorkOutput({ source: 'team-share', status: 'completed', title: '共享产物', content: '内容' })?.source
    ).toBe('team-share')
  })

  it('limits long content and excerpt', () => {
    const output = normalizeWorkOutput({
      source: 'agent-task',
      status: 'completed',
      content: 'x'.repeat(WORK_OUTPUT_LIMITS.contentLength + 100)
    })
    expect(output?.content).toHaveLength(WORK_OUTPUT_LIMITS.contentLength)
    expect(output?.excerpt.length).toBeLessThanOrEqual(WORK_OUTPUT_LIMITS.excerptLength)
    expect(buildWorkOutputExcerpt('a\n\tb', 3)).toBe('a b')
  })

  it('builds summaries without content and normalizes search queries', () => {
    const summary = normalizeWorkOutputSummary({
      source: 'agent-task',
      status: 'completed',
      title: '摘要',
      content: '正文'
    })
    expect(summary).not.toBeNull()
    expect(summary).not.toHaveProperty('content')
    expect(summary?.title).toBe('摘要')
    expect(normalizeWorkOutputSearch({ query: '  部署  ', limit: 999 })).toEqual({
      keyword: '部署',
      limit: WORK_OUTPUT_LIMITS.searchMax
    })
    expect(normalizeWorkOutputSearch({})).toEqual({ keyword: '', limit: WORK_OUTPUT_LIMITS.searchDefault })
  })
})
