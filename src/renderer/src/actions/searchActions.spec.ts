import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  openWorkOutput: vi.fn(),
  openWorkOverview: vi.fn(),
  openPluginPanel: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
  showInfo: vi.fn()
}))

vi.mock('@/ipc', () => ({
  clipboardHistory: vi.fn(async () => ({ entries: [], paused: false })),
  clipboardSetPaused: vi.fn(async () => true),
  getConfig: vi.fn(async () => ({})),
  openSettings: vi.fn(),
  patchConfig: vi.fn(async () => true),
  pluginsRunAction: vi.fn(async () => ({ success: true }))
}))
vi.mock('@/composables', () => ({
  openUpdateCenter: vi.fn(),
  openWorkOverview: mocks.openWorkOverview,
  openWorkOutput: mocks.openWorkOutput,
  openPluginPanel: mocks.openPluginPanel,
  useToast: () => ({ showError: mocks.showError, showSuccess: mocks.showSuccess, showInfo: mocks.showInfo })
}))
vi.mock('@/icons', () => ({ iconSvg: () => '<svg />' }))
vi.mock('@/i18n', () => ({ t: (key) => key }))
vi.mock('@/utils/clipboard', () => ({ copyToClipboard: vi.fn(async () => true) }))

const { buildSearchActions } = await import('./searchActions')

function build(outputs) {
  return buildSearchActions({
    navigate: vi.fn(),
    addRecent: vi.fn(),
    sendText: vi.fn(),
    openSplit: vi.fn(),
    outputs
  })
}

describe('search output actions', () => {
  it('renders an output result and opens the output detail on run', async () => {
    const actions = build([
      {
        id: 'out-1',
        title: '部署结果',
        status: 'completed',
        source: 'agent-task',
        excerpt: '部署完成',
        workspace: '/tmp/project'
      }
    ])
    const action = actions.find((item) => item.id === 'output:out-1')
    expect(action).toMatchObject({ group: 'output', title: '部署结果' })
    expect(action.subtitle).toContain('已完成')
    await action.run()
    expect(mocks.openWorkOutput).toHaveBeenCalledWith('out-1')
  })

  it('opens a plugin read-only panel from the command palette', async () => {
    const actions = buildSearchActions({
      navigate: vi.fn(),
      addRecent: vi.fn(),
      sendText: vi.fn(),
      openSplit: vi.fn(),
      pluginCommands: [
        {
          id: 'panel-team-guide',
          title: '团队规范',
          subtitle: '只读面板',
          action: 'panel',
          target: 'team-guide',
          plugin: 'readonly-panel-example',
          panel: { id: 'team-guide', title: '团队规范', content: '# 规范' }
        }
      ]
    })
    const action = actions.find((item) => item.id === 'plugin:readonly-panel-example:panel-team-guide')
    expect(action).toBeTruthy()
    await action.run()
    expect(mocks.openPluginPanel).toHaveBeenCalledWith('readonly-panel-example', {
      id: 'team-guide',
      title: '团队规范',
      content: '# 规范'
    })
  })

  it('searches works and routes to the matching task or run', async () => {
    const navigate = vi.fn()
    const actions = buildSearchActions({
      navigate,
      addRecent: vi.fn(),
      sendText: vi.fn(),
      openSplit: vi.fn(),
      works: [
        {
          id: 'scheduled:t1',
          source: 'scheduled',
          sourceId: 't1',
          title: '每日备份',
          workspace: '/tmp/project'
        }
      ]
    })
    const action = actions.find((item) => item.id === 'work:scheduled:t1')
    expect(action).toMatchObject({ group: 'resource', title: '每日备份' })
    expect(action.keywords).toContain('计划任务')
    await action.run()
    expect(navigate).toHaveBeenCalledWith('/scheduled-tasks?task=t1')
  })

  it('offers a command to open the task overview', async () => {
    const actions = buildSearchActions({
      navigate: vi.fn(),
      addRecent: vi.fn(),
      sendText: vi.fn(),
      openSplit: vi.fn()
    })
    const action = actions.find((item) => item.id === 'command:work-overview')
    expect(action?.title).toBe('打开任务总览')
    await action.run()
    expect(mocks.openWorkOverview).toHaveBeenCalled()
  })
})
