// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import TaskPanel from './TaskPanel.vue'

const listRunTraces = vi.fn()
const readRunTrace = vi.fn()

vi.mock('@/ipc', () => ({
  listRunTraces: (...args) => listRunTraces(...args),
  readRunTrace: (...args) => readRunTrace(...args)
}))

const messages = [
  {
    role: 'assistant',
    createdAt: 3,
    fileChanges: [{ path: 'src/login.ts' }]
  }
]

function mountPanel() {
  return mount(TaskPanel, {
    props: {
      conversationId: 's1',
      workspace: '/repo',
      title: '修复登录',
      running: false,
      messages,
      rollbackBusy: false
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
