import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loadChatSessionMetaRows: vi.fn(),
  listScheduledTasks: vi.fn(),
  listAutomationRuns: vi.fn()
}))

vi.mock('./sqlite/chatRepository', () => ({ loadChatSessionMetaRows: mocks.loadChatSessionMetaRows }))
vi.mock('./automation/scheduledTasks', () => ({ listScheduledTasks: mocks.listScheduledTasks }))
vi.mock('./sqlite/automationRepository', () => ({ listAutomationRuns: mocks.listAutomationRuns }))

const { listWork } = await import('./workIndex')

describe('work read model', () => {
  beforeEach(() => {
    mocks.loadChatSessionMetaRows.mockReset()
    mocks.listScheduledTasks.mockReset()
    mocks.listAutomationRuns.mockReset()
    mocks.loadChatSessionMetaRows.mockResolvedValue([])
    mocks.listScheduledTasks.mockResolvedValue({ success: true, tasks: [] })
    mocks.listAutomationRuns.mockResolvedValue([])
  })

  it('aggregates chat tasks, scheduled tasks and automation runs', async () => {
    mocks.loadChatSessionMetaRows.mockResolvedValue([
      {
        id: 'chat-1',
        title: '部署检查',
        workspace: '/tmp/project',
        task: { goal: '检查部署', status: 'running' },
        createdAt: 100,
        updatedAt: 500
      },
      { id: 'chat-no-task', title: '普通会话', createdAt: 100, updatedAt: 400 },
      { id: 'chat-archived', archived: true, task: { goal: '旧任务', status: 'completed' }, updatedAt: 600 }
    ])
    mocks.listScheduledTasks.mockResolvedValue({
      success: true,
      tasks: [
        {
          id: 'sched-1',
          name: '每日备份',
          enabled: true,
          action: 'agent',
          lastStatus: 'success',
          lastRunAt: 300,
          createdAt: 50
        },
        { id: 'sched-2', name: '停用任务', enabled: false, createdAt: 60 }
      ]
    })
    mocks.listAutomationRuns.mockResolvedValue([
      { id: 'run-1', ruleName: '剪贴板清理', status: 'running', startedAt: 700, createdAt: 650 },
      { id: 'run-2', ruleName: '上传完成', status: 'error', endedAt: 200, createdAt: 150 }
    ])

    const result = await listWork({ limit: 20 })
    expect(result.success).toBe(true)
    expect(result.counts).toEqual({ chat: 1, scheduled: 2, automation: 2 })
    expect(result.total).toBe(5)
    expect(result.items.map((item) => item.id)).toEqual([
      'automation:run-1',
      'chat:chat-1',
      'scheduled:sched-1',
      'automation:run-2',
      'scheduled:sched-2'
    ])
    expect(result.items.find((item) => item.id === 'chat:chat-1')).toMatchObject({
      status: 'running',
      trigger: 'manual'
    })
    expect(result.items.find((item) => item.id === 'scheduled:sched-2')).toMatchObject({
      status: 'disabled',
      trigger: 'schedule',
      enabled: false
    })
    expect(result.items.find((item) => item.id === 'automation:run-2')).toMatchObject({
      status: 'failed',
      trigger: 'event'
    })
  })

  it('filters by source and applies the limit', async () => {
    mocks.loadChatSessionMetaRows.mockResolvedValue([
      {
        id: 'chat-1',
        title: '任务',
        task: { goal: '目标', status: 'draft' },
        updatedAt: 100
      }
    ])
    mocks.listScheduledTasks.mockResolvedValue({
      success: true,
      tasks: [{ id: 'sched-1', name: '计划', enabled: true, createdAt: 200 }]
    })
    const filtered = await listWork({ source: 'scheduled', limit: 1 })
    expect(filtered.items.map((item) => item.id)).toEqual(['scheduled:sched-1'])
    expect(filtered.counts.chat).toBe(1)
    const limited = await listWork({ limit: 1 })
    expect(limited.total).toBe(2)
    expect(limited.items).toHaveLength(1)
    const page = await listWork({ limit: 1, offset: 1 })
    expect(page.items.map((item) => item.id)).toEqual(['chat:chat-1'])
    expect(page.offset).toBe(1)
  })

  it('keeps other sources when one source fails', async () => {
    mocks.loadChatSessionMetaRows.mockRejectedValue(new Error('db down'))
    mocks.listScheduledTasks.mockResolvedValue({
      success: true,
      tasks: [{ id: 'sched-1', name: '计划', enabled: true, createdAt: 200 }]
    })
    const result = await listWork()
    expect(result.items.map((item) => item.id)).toEqual(['scheduled:sched-1'])
    expect(result.counts.chat).toBe(0)
  })
})
