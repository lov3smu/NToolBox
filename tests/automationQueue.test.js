import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-automation-'))
process.env.NTB_SQLITE_PATH = path.join(tempRoot, 'ntoolbox.db')

vi.mock('electron', () => ({
  app: { getPath: () => tempRoot }
}))

vi.mock('../src/main/utils/index.js', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

let storage
let repository

beforeAll(async () => {
  storage = await import('../src/main/services/sqlite/index.js')
  repository = await import('../src/main/services/sqlite/automationRepository.js')
})

afterAll(async () => {
  await storage?.closeStorage()
  fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
})

function makeRun(id, overrides = {}) {
  return {
    id,
    ruleId: 'rule-1',
    ruleName: '上传归档',
    event: 'upload.done',
    action: 'recipe',
    input: 'https://example.com/a.png',
    payload: { event: 'upload.done', url: 'https://example.com/a.png' },
    rule: { id: 'rule-1', name: '上传归档', event: 'upload.done', action: 'recipe', config: { recipeId: 'r1' } },
    createdAt: 1700000000000 + Number(id.replace(/\D/g, '') || 0),
    ...overrides
  }
}

describe('automation repository', () => {
  it('inserts pending runs and claims them one by one', async () => {
    await repository.insertAutomationRun(makeRun('run-1'))
    await repository.insertAutomationRun(makeRun('run-2'))

    expect(await repository.countPendingAutomationRuns()).toBe(2)

    const first = await repository.claimNextAutomationRun()
    expect(first.id).toBe('run-1')
    expect(first.status).toBe('running')
    expect(first.startedAt).toBeGreaterThan(0)
    expect(first.payload.event).toBe('upload.done')
    expect(first.rule.config.recipeId).toBe('r1')

    const second = await repository.claimNextAutomationRun()
    expect(second.id).toBe('run-2')

    expect(await repository.claimNextAutomationRun()).toBe(null)
  })

  it('finishes runs and lists newest first', async () => {
    await repository.finishAutomationRun('run-1', { status: 'success', result: 'ok', durationMs: 120 })
    await repository.finishAutomationRun('run-2', { status: 'error', error: 'boom', durationMs: 8 })

    const runs = await repository.listAutomationRuns({ limit: 10 })
    expect(runs.map((run) => run.id)).toEqual(['run-2', 'run-1'])
    expect(runs[0].status).toBe('error')
    expect(runs[0].error).toBe('boom')
    expect(runs[1].status).toBe('success')
    expect(runs[1].result).toBe('ok')
    expect(runs[1].durationMs).toBe(120)
    expect(runs[1].endedAt).toBeGreaterThan(0)
  })

  it('clears finished runs only and keeps pending items', async () => {
    await repository.insertAutomationRun(makeRun('run-3'))
    const removed = await repository.clearAutomationRuns()
    expect(removed).toBe(2)
    const runs = await repository.listAutomationRuns({ limit: 10 })
    expect(runs.map((run) => run.id)).toEqual(['run-3'])
  })

  it('prunes finished runs beyond the retention limit', async () => {
    for (let index = 4; index <= 8; index += 1) {
      await repository.insertAutomationRun(makeRun(`run-${index}`))
      await repository.finishAutomationRun(`run-${index}`, { status: 'success', result: 'ok' })
    }
    await repository.finishAutomationRun('run-3', { status: 'success', result: 'ok' })

    await repository.pruneAutomationRuns({ keep: 3 })
    const runs = await repository.listAutomationRuns({ limit: 10 })
    expect(runs).toHaveLength(3)
    expect(runs.map((run) => run.id)).toEqual(['run-8', 'run-7', 'run-6'])
  })
})
