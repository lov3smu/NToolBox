import { describe, expect, it } from 'vitest'
import { deriveAgentTask, mergeAgentTaskTemplates, normalizeAgentTaskMeta } from './agentTask'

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

describe('mergeAgentTaskTemplates', () => {
  it('appends non-duplicate templates and ignores conflicts by id or name', () => {
    const current = [{ id: 't1', name: '发布检查', goal: '检查发布', status: 'completed', createdAt: 1, updatedAt: 2 }]
    const incoming = [
      { id: 't1', name: '重名', goal: '重复 id' },
      { id: 't2', name: '发布检查', goal: '重复名称' },
      { id: 't3', name: '回归测试', goal: '运行回归', status: 'failed' }
    ]
    const result = mergeAgentTaskTemplates(current, incoming, 1000)
    expect(result.imported).toBe(1)
    expect(result.skipped).toBe(2)
    expect(result.templates.map((item) => item.id)).toEqual(['t1', 't3'])
    expect(result.templates[1]).toMatchObject({
      id: 't3',
      name: '回归测试',
      goal: '运行回归',
      status: 'draft',
      createdAt: 1000,
      updatedAt: 1000
    })
  })

  it('stops importing when the template limit is reached', () => {
    const current = Array.from({ length: 20 }, (_, index) => ({
      id: `c${index}`,
      name: `现有 ${index}`,
      goal: `目标 ${index}`
    }))
    const result = mergeAgentTaskTemplates(current, [{ id: 'new', name: '新模板', goal: '目标' }])
    expect(result.imported).toBe(0)
    expect(result.skipped).toBe(1)
    expect(result.templates).toHaveLength(20)
  })
})
