import { describe, expect, it } from 'vitest'
import { formatTaskContextBlock } from './taskContext'

describe('formatTaskContextBlock', () => {
  it('formats task, git, database and http context compactly', () => {
    const block = formatTaskContextBlock({
      task: { goal: '发布版本', status: 'failed', history: [{ goal: '旧目标', status: 'running', updatedAt: 1 }] },
      git: { isGit: true, branch: 'main', changes: 2 },
      database: [{ name: 'main_db' }, { name: 'report_db' }],
      http: { collections: [{ name: 'API' }, { name: '内部接口' }] }
    })
    expect(block).toContain('任务目标：发布版本')
    expect(block).toContain('任务状态：失败')
    expect(block).toContain('Git：main，2 个变更')
    expect(block).toContain('数据库连接：main_db、report_db')
    expect(block).toContain('HTTP 集合：API、内部接口')
    expect(block).toContain('上一状态：旧目标 / 运行中')
  })

  it('returns empty for empty context', () => {
    expect(formatTaskContextBlock({})).toBe('')
  })
})
