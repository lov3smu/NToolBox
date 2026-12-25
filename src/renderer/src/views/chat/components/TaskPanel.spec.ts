// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import TaskPanel from './TaskPanel.vue'

const listRunTraces = vi.fn()
const readRunTrace = vi.fn()
const httpStateLoad = vi.fn()
const patchConfig = vi.fn()
const agentTaskStart = vi.fn()

vi.mock('@/ipc', () => ({
  listRunTraces: (...args) => listRunTraces(...args),
  readRunTrace: (...args) => readRunTrace(...args),
  httpStateLoad: (...args) => httpStateLoad(...args),
  patchConfig: (...args) => patchConfig(...args),
  agentTaskStart: (...args) => agentTaskStart(...args)
}))

vi.mock('@/composables', () => ({
  useConfig: () => ({ config: { value: { database: { connections: [] }, ai: { task_templates: [] } } } })
}))

const messages = [
  {
    role: 'assistant',
    createdAt: 3,
    fileChanges: [{ path: 'src/login.ts' }]
  }
]

function mountPanel(overrides = {}) {
  return mount(TaskPanel, {
    props: {
      conversationId: 's1',
      workspace: '/repo',
      title: '修复登录',
      running: false,
      messages,
      rollbackBusy: false,
      ...overrides
    }
  })
}

describe('TaskPanel', () => {
  it('emits persisted goal and status edits', async () => {
    listRunTraces.mockResolvedValue({ items: [{ id: 'r1' }], total: 1 })
    readRunTrace.mockResolvedValue({
      success: true,
      trace: { id: 'r1', termination: 'error', plan: { goal: '旧目标', steps: [] } }
    })
    const wrapper = mountPanel()
    await flushPromises()

    const edit = wrapper.findAll('button').find((button) => button.text() === '编辑')
    await edit.trigger('click')
    await wrapper.find('textarea').setValue('新目标')
    const save = wrapper.findAll('button').find((button) => button.text() === '保存')
    await save.trigger('click')

    expect(wrapper.emitted('update-task')?.[0]?.[0]).toMatchObject({ goal: '新目标', status: 'failed' })
  })

  it('saves the current task as a template', async () => {
    listRunTraces.mockResolvedValue({ items: [], total: 0 })
    readRunTrace.mockResolvedValue({ success: false })
    patchConfig.mockResolvedValue(true)
    const wrapper = mountPanel()
    await flushPromises()

    const save = wrapper.findAll('button').find((button) => button.text().includes('保存为模板'))
    await save.trigger('click')
    await flushPromises()

    expect(patchConfig).toHaveBeenCalled()
    expect(patchConfig.mock.calls[0][0].ai.task_templates[0].goal).toBe('修复登录')
  })

  it('shows task list filters and context sources', async () => {
    listRunTraces.mockResolvedValue({ items: [], total: 0 })
    httpStateLoad.mockResolvedValue({ success: true, state: { collections: [{ name: 'API 集合' }] } })
    const wrapper = mountPanel({
      sessions: [
        { id: 's1', title: '当前任务', updatedAt: 2, task: { status: 'running' } },
        { id: 's2', title: '历史任务', updatedAt: 1, task: { status: 'completed' } }
      ],
      activeSessionId: 's1',
      workspaceInfo: { isGit: true, branch: 'main', changes: 2 }
    })
    await flushPromises()

    expect(wrapper.text()).toContain('任务列表')
    expect(wrapper.text()).toContain('历史任务')
    expect(wrapper.text()).toContain('main')
    expect(wrapper.text()).toContain('API 集合')
    await wrapper.findAll('.task-list-item')[1].trigger('click')
    expect(wrapper.emitted('select-session')?.[0]).toEqual(['s2'])
  })

  it('derives task status, plan and artifacts from the latest trace', async () => {
    listRunTraces.mockResolvedValue({ items: [{ id: 'r1' }], total: 2 })
    readRunTrace.mockResolvedValue({
      success: true,
      trace: {
        id: 'r1',
        goal: '修复登录',
        termination: 'error',
        plan: { goal: '修复登录', steps: [{ id: '1', title: '定位问题', status: 'done' }] }
      }
    })
    const wrapper = mountPanel()
    await flushPromises()

    expect(wrapper.text()).toContain('修复登录')
    expect(wrapper.text()).toContain('失败')
    expect(wrapper.text()).toContain('定位问题')
    expect(wrapper.text()).toContain('src/login.ts')
    expect(wrapper.text()).toContain('运行 2 次')

    const traceButton = wrapper.findAll('button').find((button) => button.text().includes('查看执行轨迹'))
    await traceButton.trigger('click')
    expect(wrapper.emitted('open-trace')?.[0]).toEqual([{ traceId: 'r1' }])
  })
})
