import { describe, expect, it } from 'vitest'
import {
  collectArtifacts,
  collectSources,
  collectSubagents,
  collectToolRuns,
  collectWebPages,
  hostnameOf,
  parseToolArgs
} from './chatWorkspace'

const session = {
  id: 's1',
  messages: [
    {
      steps: [
        { id: 'step-1', name: 'file-ops', status: 'done', metadata: { action: 'write', destination: 'src/app.js' } },
        { id: 'step-2', name: 'web-fetch', status: 'running', arguments: '{"url":"https://vuejs.org/guide"}' },
        { name: 'subagent', status: 'error', arguments: '{"task":"检查依赖"}' }
      ]
    },
    {
      steps: [{ id: 'step-3', name: 'file-ops', result: '已写入：docs/readme.md（120 字节）' }],
      attachments: [
        { name: 'note.txt', kind: 'text' },
        { name: 'chart.png', kind: 'image' }
      ]
    }
  ]
}

describe('chatWorkspace collectors', () => {
  it('collects tool runs with reversed order and status labels', () => {
    const runs = collectToolRuns([session])
    expect(runs).toHaveLength(4)
    expect(runs.map((run) => run.key)).toEqual(['s1-1-step-3', 's1-0-2', 's1-0-step-2', 's1-0-step-1'])
    expect(runs.find((run) => run.key === 's1-0-step-2').statusText).toBe('执行中')
    expect(runs.find((run) => run.key === 's1-0-step-1').statusText).toBe('完成')
  })

  it('collects artifacts from metadata and result text without duplicates', () => {
    const runs = [
      { name: 'file-ops', metadata: { action: 'write', destination: 'src/app.js' } },
      { name: 'file-ops', metadata: { action: 'write', destination: 'src\\app.js' } },
      { name: 'file-ops', result: '已写入：docs/readme.md（120 字节）' },
      { name: 'file-ops', metadata: { action: 'read', path: 'src/other.js' } },
      { name: 'web-fetch', result: '已获取网页' }
    ]
    const artifacts = collectArtifacts(runs, '/work/space')
    expect(artifacts.map((item) => item.key)).toEqual(['file:src/app.js', 'file:docs/readme.md'])
    expect(artifacts[0]).toMatchObject({
      type: 'file',
      label: 'app.js',
      detail: 'src/app.js',
      target: '/work/space/src/app.js'
    })
  })

  it('collects unique web pages from metadata or web-fetch arguments', () => {
    const runs = [
      { name: 'web-fetch', metadata: { finalUrl: 'https://vuejs.org/guide', title: 'Vue Guide' } },
      { name: 'web-fetch', arguments: '{"url":"https://vuejs.org/guide"}' },
      { name: 'web-fetch', arguments: '{"url":"https://example.com/docs"}' },
      { name: 'web-fetch', arguments: 'not-json' }
    ]
    const pages = collectWebPages(runs)
    expect(pages).toHaveLength(2)
    expect(pages[0]).toMatchObject({
      key: 'web:https://vuejs.org/guide',
      label: 'Vue Guide',
      url: 'https://vuejs.org/guide'
    })
    expect(pages[1].detail).toBe('example.com')
  })

  it('collects subagents with task fallbacks', () => {
    const runs = [
      { key: 'a', name: 'subagent', status: 'done', arguments: '{"task":"检查依赖"}' },
      { key: 'b', name: 'subagent', result: '完成摘要内容', duration: 12 },
      { key: 'c', name: 'other' }
    ]
    const subagents = collectSubagents(runs)
    expect(subagents).toHaveLength(2)
    expect(subagents[0].task).toBe('检查依赖')
    expect(subagents[1].task).toBe('完成摘要内容')
    expect(subagents[1].status).toBe('done')
  })

  it('expands metadata subtasks with normalized statuses and fallbacks', () => {
    const metadata = {
      subtasks: [
        { id: 'sub-1', task: '查询表结构', status: 'success', output: '字段为 id', durationMs: 20 },
        { id: 'sub-2', task: '', status: 'budget', error: '预算不足', durationMs: 0 },
        { id: 'sub-3', task: '联网检索', status: 'timeout', error: '超时' },
        { id: 'sub-4', task: '等待中', status: 'running' }
      ]
    }
    const runs = [
      { key: 'a', name: 'subagent', status: 'done', metadata },
      { key: 'b', name: 'subagent', status: 'done', metadata: JSON.stringify(metadata) },
      { key: 'c', name: 'subagent', metadata: { subtasks: [] }, result: '旧格式摘要' }
    ]
    const subagents = collectSubagents(runs)
    expect(subagents).toHaveLength(9)
    expect(subagents[0]).toMatchObject({
      key: 'a:sub-sub-1',
      status: 'success',
      statusText: '成功',
      task: '查询表结构',
      output: '字段为 id',
      parentKey: 'a'
    })
    expect(subagents[1]).toMatchObject({
      key: 'a:sub-sub-2',
      status: 'error',
      statusText: '预算不足',
      task: '子智能体任务',
      error: '预算不足'
    })
    expect(subagents[2]).toMatchObject({ status: 'error', statusText: '超时' })
    expect(subagents[3]).toMatchObject({ status: 'running', statusText: '执行中' })
    expect(subagents[4].key).toBe('b:sub-sub-1')
    expect(subagents[8]).toMatchObject({
      key: 'c',
      status: 'done',
      task: '旧格式摘要',
      output: '旧格式摘要'
    })
  })

  it('merges web pages, artifacts and attachments into sources without duplicates', () => {
    const webPages = [{ key: 'web:https://a.dev', type: 'web' }]
    const artifacts = [
      { key: 'file:src/app.js', type: 'file' },
      { key: 'web:https://a.dev', type: 'web' }
    ]
    const sources = collectSources(webPages, artifacts, [session])
    expect(sources.map((item) => item.key)).toEqual([
      'web:https://a.dev',
      'file:src/app.js',
      'attachment:s1-1-0',
      'attachment:s1-1-1'
    ])
    expect(sources[2]).toMatchObject({ label: 'note.txt', detail: '文本附件' })
    expect(sources[3]).toMatchObject({ label: 'chart.png', detail: '图片附件' })
  })

  it('parses tool arguments and hostnames defensively', () => {
    expect(parseToolArgs('{"a":1}')).toEqual({ a: 1 })
    expect(parseToolArgs('nope')).toEqual({})
    expect(parseToolArgs('')).toEqual({})
    expect(hostnameOf('https://vuejs.org/guide')).toBe('vuejs.org')
    expect(hostnameOf('not-a-url')).toBe('')
  })
})
