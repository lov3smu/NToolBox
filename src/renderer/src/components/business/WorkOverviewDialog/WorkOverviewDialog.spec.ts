// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import WorkOverviewDialog from './WorkOverviewDialog.vue'

const mocks = vi.hoisted(() => ({
  workList: vi.fn(),
  workOutputsGet: vi.fn(),
  workOutputsExportShare: vi.fn(async () => ({ success: true })),
  push: vi.fn()
}))

vi.mock('@/ipc', () => ({
  workList: mocks.workList,
  workOutputsGet: mocks.workOutputsGet,
  workOutputsExportShare: mocks.workOutputsExportShare
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/composables', () => ({
  useToast: () => ({ showSuccess: vi.fn(), showError: vi.fn() }),
  sendResourceTo: vi.fn(() => true)
}))

describe('WorkOverviewDialog', () => {
  it('lists works and opens an output detail', async () => {
    mocks.workList.mockResolvedValue({
      success: true,
      items: [
        {
          id: 'chat:s1',
          source: 'chat',
          sourceId: 's1',
          title: '部署任务',
          status: 'running',
          workspace: '/tmp/project',
          updatedAt: 1000
        }
      ],
      total: 1
    })
    mocks.workOutputsGet.mockResolvedValue({
      success: true,
      output: {
        id: 'out-1',
        source: 'agent-task',
        sourceId: 'task-1',
        title: '部署结果',
        status: 'completed',
        content: '完整结果内容',
        files: [],
        workspace: ''
      }
    })
    const wrapper = mount(WorkOverviewDialog, { props: { visible: true }, attachTo: document.body })
    await flushPromises()
    expect(document.body.textContent).toContain('部署任务')
    await wrapper.setProps({ outputId: 'out-1' })
    await flushPromises()
    expect(document.body.textContent).toContain('完整结果内容')
    const exportButton = [...document.body.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('导出运行产物资源包')
    )
    expect(exportButton).toBeTruthy()
    exportButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()
    expect(mocks.workOutputsExportShare).toHaveBeenCalledWith('out-1')
    wrapper.unmount()
  })

  it('loads more works and opens a scheduled task from its source id', async () => {
    mocks.workList.mockResolvedValueOnce({
      success: true,
      items: [
        {
          id: 'scheduled:t1',
          source: 'scheduled',
          sourceId: 't1',
          title: '每日备份',
          status: 'ready',
          workspace: '',
          updatedAt: 2000
        }
      ],
      total: 2
    })
    mocks.workList.mockResolvedValueOnce({
      success: true,
      items: [
        {
          id: 'chat:s1',
          source: 'chat',
          sourceId: 's1',
          title: '部署任务',
          status: 'running',
          workspace: '',
          updatedAt: 1000
        }
      ],
      total: 2
    })
    const wrapper = mount(WorkOverviewDialog, { props: { visible: true }, attachTo: document.body })
    await flushPromises()
    expect(mocks.workList).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 30, offset: 0, source: '' }))

    const moreButton = [...document.body.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('加载更多')
    )
    moreButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()
    expect(mocks.workList).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 30, offset: 1 }))
    expect(document.body.textContent).toContain('部署任务')

    const scheduledButton = [...document.body.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('每日备份')
    )
    scheduledButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()
    expect(mocks.push).toHaveBeenCalledWith({ path: '/scheduled-tasks', query: { task: 't1' } })
    wrapper.unmount()
  })

  it('labels and does not route team-share output sources', async () => {
    mocks.push.mockClear()
    mocks.workList.mockResolvedValueOnce({ success: true, items: [], total: 0 })
    mocks.workOutputsGet.mockResolvedValue({
      success: true,
      output: {
        id: 'out-shared',
        source: 'team-share',
        sourceId: 'bundle-1',
        title: '共享产物',
        status: 'completed',
        content: '共享内容',
        files: [],
        workspace: ''
      }
    })
    const wrapper = mount(WorkOverviewDialog, {
      props: { visible: true, outputId: 'out-shared' },
      attachTo: document.body
    })
    await flushPromises()
    expect(document.body.textContent).toContain('团队共享')
    const sourceButton = [...document.body.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('打开来源任务')
    )
    expect(sourceButton).toBeUndefined()
    expect(mocks.push).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
