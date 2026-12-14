import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-workflow-service-'))
process.env.NTB_SQLITE_PATH = path.join(tempRoot, 'ntoolbox.db')

vi.mock('electron', () => ({
  app: { getPath: () => tempRoot }
}))

vi.mock('../../utils/index', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

vi.mock('../config', () => ({
  getConfig: () => ({ recipes: [], ai: { provider: 'mock' } })
}))

let storage
let service

beforeAll(async () => {
  storage = await import('../sqlite/index')
  service = await import('./index')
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

function conditionWorkflow(overrides = {}) {
  return {
    id: 'wf-condition',
    name: '关键词判断',
    enabled: true,
    nodes: [{ id: 'check', type: 'condition', config: { operator: 'contains', value: 'urgent' } }],
    ...overrides
  }
}

describe('workflow service', () => {
  it('saves, validates, lists and deletes workflows', async () => {
    const invalid = await service.saveWorkflow({ name: '', nodes: [] })
    expect(invalid.success).toBe(false)
    expect(invalid.error).toContain('工作流名称')

    const saved = await service.saveWorkflow(conditionWorkflow())
    expect(saved.success).toBe(true)
    expect(saved.workflow.id).toBe('wf-condition')
    const state = await service.getWorkflowState()
    expect(state.workflows.map((item) => item.id)).toEqual(['wf-condition'])
    expect(state.runs).toEqual([])

    expect((await service.deleteWorkflow('missing')).success).toBe(false)
    expect((await service.deleteWorkflow('wf-condition')).success).toBe(true)
    expect((await service.deleteWorkflow('wf-condition')).success).toBe(false)
  })

  it('runs enabled condition workflows and records run history', async () => {
    const saved = await service.saveWorkflow(conditionWorkflow())
    expect(saved.success).toBe(true)

    const result = await service.runWorkflow({ id: 'wf-condition', input: 'this is urgent' })
    expect(result.success).toBe(true)
    expect(result.run.status).toBe('success')
    expect(result.run.results.check.output).toBe('true')
    expect(result.run.durationMs).toBeGreaterThanOrEqual(0)

    const second = await service.runWorkflow({ id: 'wf-condition', input: 'normal' })
    expect(second.success).toBe(true)
    expect(second.run.results.check.output).toBe('false')

    const runs = await service.listWorkflowRuns({ workflowId: 'wf-condition', limit: 10 })
    expect(runs).toHaveLength(2)
    const detail = await service.getWorkflowRun(second.run.id)
    expect(detail.success).toBe(true)
    expect(detail.run.input).toBe('normal')
    expect((await service.getWorkflowRun('missing')).success).toBe(false)
    expect(service.cancelWorkflowRun(second.run.id).success).toBe(false)

    const cleared = await service.clearWorkflowRuns({ workflowId: 'wf-condition' })
    expect(cleared.success).toBe(true)
    expect(cleared.removed).toBe(2)
    expect(await service.listWorkflowRuns({ workflowId: 'wf-condition' })).toEqual([])
  })

  it('rejects disabled workflows and invalid workspaces', async () => {
    await service.saveWorkflow(conditionWorkflow({ enabled: false }))
    const disabled = await service.runWorkflow({ id: 'wf-condition', input: 'urgent' })
    expect(disabled.success).toBe(false)
    expect(disabled.error).toContain('已停用')

    await service.saveWorkflow(conditionWorkflow({ id: 'wf-enabled', enabled: true }))
    const relative = await service.runWorkflow({ id: 'wf-enabled', workspace: 'relative/path' })
    expect(relative.success).toBe(false)
    expect(relative.error).toContain('绝对路径')
    const missing = await service.runWorkflow({
      id: 'wf-enabled',
      workspace: path.join(tempRoot, 'missing-dir')
    })
    expect(missing.success).toBe(false)
    expect(missing.error).toContain('工作目录不存在')
    expect((await service.runWorkflow({ id: 'missing' })).success).toBe(false)
  })

  it('creates normalized drafts', async () => {
    const draft = await service.createWorkflowDraft({ nodes: [{ id: 'a', type: 'ai', config: { prompt: 'x' } }] })
    expect(draft.id).toMatch(/^wf_/)
    expect(draft.enabled).toBe(true)
    expect(draft.nodes[0].title).toBe('a')
    expect(draft.nodes[0].config).toEqual({ prompt: 'x' })
  })
})
