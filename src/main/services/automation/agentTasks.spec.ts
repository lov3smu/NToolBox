import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const testUserData = path.join(os.tmpdir(), `ntoolbox-agent-tasks-${process.pid}`)

const mocks = vi.hoisted(() => ({
  chatStream: vi.fn(),
  recordActivityEvent: vi.fn(async () => ({})),
  notify: vi.fn(),
  saveWorkOutput: vi.fn(async () => ({ id: 'out-1' })),
  loadUserSnippets: vi.fn(async () => []),
  replaceUserSnippets: vi.fn(async () => ({ success: true }))
}))

vi.mock('electron', () => ({
  app: { getPath: () => testUserData }
}))
vi.mock('../../utils', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))
vi.mock('../agent/chat', () => ({ chatStream: mocks.chatStream }))
vi.mock('../activity', () => ({ recordActivityEvent: mocks.recordActivityEvent }))
vi.mock('../notifications', () => ({ notify: mocks.notify }))
vi.mock('../workOutputs', () => ({ saveWorkOutput: mocks.saveWorkOutput }))
vi.mock('../sqlite/snippetRepository', () => ({
  loadUserSnippets: mocks.loadUserSnippets,
  replaceUserSnippets: mocks.replaceUserSnippets
}))

const { executeAgentTask } = await import('./agentTasks')

beforeAll(() => {
  fs.mkdirSync(testUserData, { recursive: true })
})

afterAll(() => {
  fs.rmSync(testUserData, { recursive: true, force: true })
})

function agentTask(overrides = {}) {
  return {
    id: 'task-1',
    name: '部署检查',
    action: 'agent',
    prompt: '检查部署状态',
    workspace: '',
    saveStaging: false,
    retries: 0,
    ...overrides
  }
}

describe('background agent task output', () => {
  beforeEach(() => {
    mocks.chatStream.mockReset()
    mocks.saveWorkOutput.mockReset()
    mocks.saveWorkOutput.mockResolvedValue({ id: 'out-1' })
  })

  it('persists a completed output with provenance and files', async () => {
    mocks.chatStream.mockResolvedValue({
      success: true,
      content: '检查完成',
      summary: '摘要',
      fileChanges: [{ path: '/tmp/result.md' }]
    })

    await expect(executeAgentTask(agentTask())).resolves.toBe('摘要')
    expect(mocks.saveWorkOutput).toHaveBeenCalledTimes(1)
    const payload = mocks.saveWorkOutput.mock.calls[0][0]
    expect(payload).toMatchObject({
      source: 'agent-task',
      sourceId: 'task-1',
      status: 'completed',
      title: '部署检查',
      content: '检查完成',
      files: [{ path: '/tmp/result.md' }],
      workspace: ''
    })
    expect(payload.runId).toBeTruthy()
  })

  it('persists failed runs without making output write errors fatal', async () => {
    mocks.chatStream.mockResolvedValue({
      success: false,
      content: '失败内容',
      summary: '失败摘要',
      error: '执行失败',
      fileChanges: [{ path: '/tmp/partial.txt' }]
    })
    await expect(executeAgentTask(agentTask({ id: 'task-failed' }))).rejects.toThrow('执行失败')
    expect(mocks.saveWorkOutput).toHaveBeenCalledWith(
      expect.objectContaining({ sourceId: 'task-failed', status: 'failed', content: '失败内容' })
    )
  })

  it('keeps a successful task successful when output persistence throws', async () => {
    mocks.chatStream.mockResolvedValue({ success: true, content: '完成', summary: '完成' })
    mocks.saveWorkOutput.mockRejectedValueOnce(new Error('disk full'))
    await expect(executeAgentTask(agentTask({ id: 'task-disk' }))).resolves.toBe('完成')
  })
})
