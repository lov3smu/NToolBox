import { describe, expect, it } from 'vitest'
import { deriveAgentTask, normalizeAgentTaskMeta } from './agentTask'

describe('deriveAgentTask', () => {
  it('derives a running task from a trace', () => {
    const task = deriveAgentTask({
      session: { id: 's1', title: '修复登录', workspace: '/repo', createdAt: 1, updatedAt: 2 },
      messages: [{ role: 'assistant', createdAt: 3 }],
      running: true,
      trace: { id: 'r1', plan: { goal: '修复登录', steps: [{ id: '1', title: '定位', status: 'done' }] } },
      runTotal: 2
    })
    expect(task.status).toBe('running')
    expect(task.goal).toBe('修复登录')
    expect(task.steps).toEqual([{ id: '1', title: '定位', status: 'done' }])
    expect(task.runTotal).toBe(2)
  })

  it('maps termination to task status', () => {
    expect(deriveAgentTask({ trace: { termination: 'goal_reached' }, messages: [{}] }).status).toBe('completed')
    expect(deriveAgentTask({ trace: { termination: 'cancelled' }, messages: [{}] }).status).toBe('cancelled')
    expect(deriveAgentTask({ trace: { termination: 'timeout' }, messages: [{}] }).status).toBe('failed')
    expect(deriveAgentTask({ messages: [{ role: 'assistant' }] }).status).toBe('ready')
    expect(deriveAgentTask({}).status).toBe('draft')
  })

  it('prefers persisted goal and status metadata', () => {
    const task = deriveAgentTask({
      session: { id: 's1', title: '默认标题' },
      messages: [{ role: 'assistant' }],
      trace: { termination: 'goal_reached' },
      taskMeta: normalizeAgentTaskMeta({ goal: '发布版本', status: 'failed' })
    })
    expect(task.goal).toBe('发布版本')
    expect(task.status).toBe('failed')
  })

  it('collects unique file artifacts from messages', () => {
    const task = deriveAgentTask({
      session: { id: 's1' },
      messages: [
        { role: 'assistant', fileChanges: [{ path: 'a.ts' }, { path: 'b.ts' }] },
        { role: 'assistant', fileChanges: [{ path: 'a.ts' }] }
      ]
    })
    expect(task.artifacts.map((item) => item.path)).toEqual(['a.ts', 'b.ts'])
  })
})
