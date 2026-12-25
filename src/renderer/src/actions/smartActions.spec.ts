import { describe, expect, it, vi } from 'vitest'

vi.mock('@/icons', () => ({ iconSvg: (name) => `<svg data-icon="${name}" />` }))
vi.mock('@/i18n', () => ({ t: (key) => key }))

const { buildSmartActions } = await import('./smartActions')

const allActions = [
  {
    id: 'settings:appearance',
    group: 'settings',
    title: '外观',
    subtitle: '跳转到设置中的对应分区',
    keywords: '外观 主题 theme 字号 字体',
    icon: '<svg data-icon="settings" />',
    run: vi.fn()
  },
  {
    id: 'command:theme-dark',
    group: 'command',
    title: '切换到暗黑主题',
    subtitle: '主题',
    keywords: 'theme dark 暗色 深色 暗黑 外观',
    icon: '<svg data-icon="moon" />',
    risk: 'write',
    confirmHint: '将立即切换外观主题并保存到配置',
    run: vi.fn()
  },
  {
    id: 'tool:/dev-toolbox',
    group: 'tool',
    title: '开发工具箱',
    subtitle: 'JWT 解析、Hash/HMAC 等',
    keywords: '开发 工具箱 jwt hash uuid 颜色 css',
    icon: '<svg data-icon="wrench" />',
    run: vi.fn()
  }
]

describe('buildSmartActions', () => {
  it('returns nothing for an empty query', () => {
    const navigate = vi.fn()
    expect(buildSmartActions({ allActions, searchQuery: '  ', navigate })).toEqual([])
  })

  it('wraps matched regular actions while preserving their run and risk metadata', () => {
    const navigate = vi.fn()
    const smart = buildSmartActions({ allActions, searchQuery: '切换深色主题', navigate })
    const top = smart[0]
    expect(top.id).toBe('smart:command:theme-dark')
    expect(top.recordId).toBe('command:theme-dark')
    expect(top.group).toBe('smart')
    expect(top.risk).toBe('write')
    expect(top.confirmHint).toBe('将立即切换外观主题并保存到配置')
    top.run()
    expect(allActions[1].run).toHaveBeenCalledTimes(1)
    expect(navigate).not.toHaveBeenCalled()
  })

  it('routes dev natural-language queries directly to the matching toolbox tab', () => {
    const navigate = vi.fn()
    const smart = buildSmartActions({ allActions, searchQuery: '解码 jwt', navigate })
    expect(smart[0]).toMatchObject({
      id: 'smart:dev:jwt',
      title: 'JWT 解析',
      risk: 'read',
      group: 'smart'
    })
    smart[0].run()
    expect(navigate).toHaveBeenCalledWith({ path: '/dev-toolbox', query: { tab: 'jwt' } })

    const color = buildSmartActions({ allActions, searchQuery: '颜色转换', navigate })[0]
    expect(color.id).toBe('smart:dev:color')
    color.run()
    expect(navigate).toHaveBeenLastCalledWith({ path: '/dev-toolbox', query: { tab: 'color' } })
  })
})
