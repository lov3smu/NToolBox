import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-workflow-repo-'))
process.env.NTB_SQLITE_PATH = path.join(tempRoot, 'ntoolbox.db')

vi.mock('electron', () => ({
  app: { getPath: () => tempRoot }
}))

vi.mock('../../utils/index', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

let storage
let repository

beforeAll(async () => {
  storage = await import('./index')
  repository = await import('./workflowRepository')
})

beforeEach(async () => {
  const db = await storage.getStorage()
  await db.run('DELETE FROM workflow_runs')
  await db.run('DELETE FROM workflows')
})

afterAll(async () => {
  await storage?.closeStorage()
  fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
})

function makeWorkflow(overrides = {}) {
  return {
    id: 'wf-1',
    name: '每日摘要',
    description: '测试工作流',
    enabled: true,
    nodes: [
      { id: 'clean', type: 'recipe', config: { steps: [{ type: 'text', operation: 'collapse-spaces' }] } },
      { id: 'summary', type: 'ai', dependsOn: ['clean'], config: { prompt: '总结' } }
    ],
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides
  }
}

function makeRun(overrides = {}) {
  return {
    id: 'run-1',
    workflowId: 'wf-1',
    workflowName: '每日摘要',
    status: 'success',
    input: 'hello',
    workflow: makeWorkflow(),
    results: { clean: { status: 'success', output: 'hello' } },
    error: '',
    durationMs: 120,
    startedAt: 2000,
    endedAt: 2120,
    createdAt: 2000,
    ...overrides
  }
}

describe('workflow repository', () => {
  it('saves, reads, updates and deletes workflows', async () => {
    const saved = await repository.saveWorkflowRecord(makeWorkflow())
    expect(saved.nodes).toHaveLength(2)
    expect(saved.updatedAt).toBeGreaterThan(1000)
    expect(await repository.countWorkflowRecords()).toBe(1)

    const loaded = await repository.getWorkflowRecord('wf-1')
    expect(loaded).toMatchObject({ id: 'wf-1', name: '每日摘要', enabled: true })
    expect(loaded.nodes[1].dependsOn).toEqual(['clean'])

    await repository.saveWorkflowRecord(makeWorkflow({ name: '更新后的名称', enabled: false }))
    const updated = await repository.getWorkflowRecord('wf-1')
    expect(updated).toMatchObject({ name: '更新后的名称', enabled: false })
    expect(await repository.countWorkflowRecords()).toBe(1)

    const list = await repository.listWorkflowRecords()
    expect(list.map((item) => item.id)).toEqual(['wf-1'])
    expect(await repository.deleteWorkflowRecord('wf-1')).toBe(1)
    expect(await repository.getWorkflowRecord('wf-1')).toBeNull()
    expect(await repository.deleteWorkflowRecord('missing')).toBe(0)
  })

  it('inserts, lists, updates and clears run records', async () => {
    const run = await repository.insertWorkflowRun(makeRun())
    expect(run).toMatchObject({ id: 'run-1', workflowId: 'wf-1', status: 'success', durationMs: 120 })
    expect(run.results.clean.output).toBe('hello')

    await repository.insertWorkflowRun(makeRun({ id: 'run-2', status: 'running', startedAt: 3000, createdAt: 3000 }))
    await repository.insertWorkflowRun(makeRun({ id: 'run-3', workflowId: 'wf-2', startedAt: 4000, createdAt: 4000 }))

    const all = await repository.listWorkflowRuns({ limit: 10 })
    expect(all.map((item) => item.id)).toEqual(['run-3', 'run-2', 'run-1'])
    const scoped = await repository.listWorkflowRuns({ workflowId: 'wf-1', limit: 10 })
    expect(scoped.map((item) => item.id)).toEqual(['run-2', 'run-1'])

    const patched = await repository.updateWorkflowRun('run-2', {
      status: 'error',
      error: '失败',
      durationMs: 50,
      endedAt: 3050,
      results: { clean: { status: 'error', output: '' } }
    })
    expect(patched).toMatchObject({ status: 'error', error: '失败', durationMs: 50, endedAt: 3050 })

    await repository.insertWorkflowRun(makeRun({ id: 'run-4', status: 'running', startedAt: 5000, createdAt: 5000 }))
    expect(await repository.clearWorkflowRuns({})).toBe(3)
    expect((await repository.listWorkflowRuns({ limit: 10 })).map((item) => item.id)).toEqual(['run-4'])
    expect(await repository.getWorkflowRunRecord('run-1')).toBeNull()
  })

  it('prunes old finished runs while keeping running runs and limits', async () => {
    for (let index = 0; index < 4; index += 1) {
      await repository.insertWorkflowRun(
        makeRun({ id: `old-${index}`, status: 'success', startedAt: 1000 + index, createdAt: 1000 + index })
      )
    }
    await repository.insertWorkflowRun(makeRun({ id: 'running', status: 'running', startedAt: 5000, createdAt: 5000 }))
    const removed = await repository.pruneWorkflowRuns({ keep: 2 })
    expect(removed).toBe(2)
    const remaining = await repository.listWorkflowRuns({ limit: 10 })
    expect(remaining).toHaveLength(3)
    expect(remaining.some((item) => item.id === 'running')).toBe(true)
    expect(remaining.some((item) => item.id === 'old-3')).toBe(true)
    expect(remaining.some((item) => item.id === 'old-2')).toBe(true)
  })
})
