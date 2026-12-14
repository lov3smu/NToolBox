import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-work-output-'))
process.env.NTB_SQLITE_PATH = path.join(tempRoot, 'ntoolbox.db')

vi.mock('electron', () => ({
  app: { getPath: () => tempRoot }
}))

vi.mock('../../utils/index', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

const DAY = 24 * 60 * 60 * 1000
const NOW = 1800000000000

let storage
let repository

beforeAll(async () => {
  storage = await import('./index')
  repository = await import('./workOutputRepository')
})

afterAll(async () => {
  await storage?.closeStorage()
  fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
})

function makeOutput(overrides = {}) {
  return {
    source: 'agent-task',
    sourceId: 'task-1',
    runId: 'run-1',
    status: 'completed',
    title: '部署结果',
    content: '部署完成，包含文件与环境信息',
    files: ['/tmp/report.md'],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides
  }
}

describe('work output repository', () => {
  it('saves, reads and lists outputs', async () => {
    const saved = await repository.saveWorkOutput(makeOutput())
    expect(saved?.id).toMatch(/^out-/)
    expect(saved?.source).toBe('agent-task')
    expect(saved?.files).toEqual(['/tmp/report.md'])
    expect(await repository.getWorkOutput(saved.id)).toMatchObject({
      id: saved.id,
      title: '部署结果',
      status: 'completed'
    })
    const page = await repository.listWorkOutputs({ limit: 10 })
    expect(page.total).toBeGreaterThanOrEqual(1)
    expect(page.items.some((item) => item.id === saved.id)).toBe(true)
  })

  it('is idempotent by source, source id and run id', async () => {
    const first = await repository.saveWorkOutput(makeOutput({ sourceId: 'task-idem', runId: 'run-idem' }))
    const second = await repository.saveWorkOutput(
      makeOutput({ sourceId: 'task-idem', runId: 'run-idem', content: '更新后的结果', updatedAt: NOW + 10 })
    )
    expect(second?.id).toBe(first?.id)
    expect(second?.content).toBe('更新后的结果')
    expect(second?.createdAt).toBe(NOW)
    const page = await repository.listWorkOutputs({ limit: 100 })
    expect(page.items.filter((item) => item.sourceId === 'task-idem')).toHaveLength(1)
  })

  it('searches chinese content through FTS and short-query fallback', async () => {
    await repository.saveWorkOutput(
      makeOutput({
        sourceId: 'task-search',
        runId: 'run-search',
        title: '发布检查',
        content: '发布上线检查清单：数据库迁移与回滚脚本'
      })
    )
    const fts = await repository.searchWorkOutputs('发布上线')
    expect(fts.some((item) => item.sourceId === 'task-search')).toBe(true)
    const short = await repository.searchWorkOutputs('回滚')
    expect(short.some((item) => item.sourceId === 'task-search')).toBe(true)
    expect(await repository.searchWorkOutputs('不存在的关键词')).toEqual([])
  })

  it('removes fts rows together with outputs', async () => {
    const saved = await repository.saveWorkOutput(
      makeOutput({ sourceId: 'task-delete', runId: 'run-delete', content: '准备删除的部署记录' })
    )
    expect(await repository.getWorkOutput(saved.id)).not.toBeNull()
    expect(await repository.deleteWorkOutput(saved.id)).toBe(true)
    expect(await repository.getWorkOutput(saved.id)).toBeNull()
    expect(await repository.searchWorkOutputs('部署记录')).toEqual([])
  })

  it('prunes by age and keeps the newest records under the cap', async () => {
    const db = await storage.getStorage()
    await db.run('DELETE FROM work_outputs_fts')
    await db.run('DELETE FROM work_outputs')

    await repository.saveWorkOutput(
      makeOutput({ sourceId: 'old', runId: 'old', createdAt: NOW - 40 * DAY, updatedAt: NOW - 40 * DAY })
    )
    await repository.saveWorkOutput(makeOutput({ sourceId: 'fresh', runId: 'fresh', createdAt: NOW }))
    expect(await repository.pruneWorkOutputs({ now: NOW, retentionDays: 30 })).toBe(1)
    expect((await repository.listWorkOutputs({ limit: 10 })).items.map((item) => item.sourceId)).toEqual(['fresh'])

    await db.run('DELETE FROM work_outputs_fts')
    await db.run('DELETE FROM work_outputs')
    for (const index of [1, 2, 3]) {
      await repository.saveWorkOutput(
        makeOutput({ sourceId: `cap-${index}`, runId: `cap-${index}`, createdAt: NOW + index * 1000 })
      )
    }
    expect(await repository.pruneWorkOutputs({ now: NOW + 5000, retentionDays: 0, max: 2 })).toBe(1)
    const remaining = await repository.listWorkOutputs({ limit: 10 })
    expect(remaining.items.map((item) => item.sourceId).sort()).toEqual(['cap-2', 'cap-3'])
    const ftsRows = await db.all('SELECT output_id FROM work_outputs_fts')
    expect(ftsRows).toHaveLength(2)
  })
})
