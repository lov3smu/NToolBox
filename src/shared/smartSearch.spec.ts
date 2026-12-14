import { describe, expect, it } from 'vitest'
import { extractSmartTerms, normalizeSmartQuery, rankSmartActions } from './smartSearch'

const actions = [
  {
    id: 'settings:general',
    group: 'settings',
    title: '通用',
    subtitle: '跳转到设置中的对应分区',
    keywords: '常规 通用 general 启动 startup 语言 language 通知 notification 剪贴板 clipboard 设置 settings'
  },
  {
    id: 'settings:appearance',
    group: 'settings',
    title: '外观',
    subtitle: '跳转到设置中的对应分区',
    keywords: '外观 主题 theme 主题风格 theme style 字号 font 字体 语言 language 设置 settings appearance'
  },
  {
    id: 'settings:network',
    group: 'settings',
    title: '网络',
    subtitle: '跳转到设置中的对应分区',
    keywords: '网络 network 代理 proxy 镜像 mirror 更新源 设置 settings'
  },
  {
    id: 'settings:assistant',
    group: 'settings',
    title: 'AI 助手',
    subtitle: '跳转到设置中的对应分区',
    keywords: 'ai 助手 assistant 人设 审批 本地 隐私 设置 settings'
  },
  {
    id: 'command:check-updates',
    group: 'command',
    title: '检查更新',
    subtitle: '检查并安装应用更新',
    keywords: 'update upgrade version'
  },
  {
    id: 'command:theme-dark',
    group: 'command',
    title: '切换到暗黑主题',
    subtitle: '主题',
    keywords: 'theme dark 暗色 深色 暗黑 夜间 外观'
  },
  {
    id: 'command:theme-light',
    group: 'command',
    title: '切换到明亮主题',
    subtitle: '主题',
    keywords: 'theme light 亮色 浅色 明亮 外观'
  },
  {
    id: 'settings:search:暂停剪贴板记录',
    group: 'settings',
    title: '在设置中搜索「暂停剪贴板记录」',
    subtitle: '定位到具体设置项',
    keywords: '设置 settings 搜索 search 暂停剪贴板记录',
    fallback: true
  },
  {
    id: 'command:clipboard-pause',
    group: 'command',
    title: '暂停或恢复剪贴板记录',
    subtitle: '剪贴板',
    keywords: 'clipboard pause resume 剪贴板 暂停 恢复'
  },
  {
    id: 'smart:dev:jwt',
    group: 'smart',
    title: 'JWT 解析',
    subtitle: '打开开发工具箱',
    keywords: 'jwt token 令牌 解码 解析 校验 签名 hmac 开发',
    boost: 4
  },
  {
    id: 'smart:dev:uuid',
    group: 'smart',
    title: 'UUID / ULID',
    subtitle: '打开开发工具箱',
    keywords: 'uuid ulid 标识符 批量 生成 随机 id 开发',
    boost: 4
  },
  {
    id: 'smart:dev:color',
    group: 'smart',
    title: '颜色转换',
    subtitle: '打开开发工具箱',
    keywords: 'color 颜色 配色 hex rgb hsl 色板 转换 开发',
    boost: 4
  },
  {
    id: 'smart:dev:css',
    group: 'smart',
    title: 'CSS 生成',
    subtitle: '打开开发工具箱',
    keywords: 'css 渐变 gradient 阴影 shadow 毛玻璃 glass 圆角 radius 样式 片段 生成 开发',
    boost: 4
  }
]

describe('smartSearch', () => {
  it('strips polite words and leading verbs from natural queries', () => {
    expect(normalizeSmartQuery('请帮我打开网络设置')).toBe('网络设置')
    expect(normalizeSmartQuery('切换到深色主题')).toBe('深色主题')
    expect(normalizeSmartQuery('解码 JWT')).toBe('jwt')
    expect(normalizeSmartQuery('生成 uuid，谢谢')).toBe('uuid 谢谢')
    expect(normalizeSmartQuery('   ')).toBe('')
  })

  it('extracts latin tokens and CJK bigrams', () => {
    const terms = extractSmartTerms('打开网络设置')
    expect(terms.get('网络设置')).toBe(10)
    expect(terms.get('网络')).toBe(2)
    expect(terms.get('设置')).toBe(2)
    expect(extractSmartTerms('jwt').get('jwt')).toBe(10)
  })

  it('matches natural language requests to settings, commands and dev shortcuts', () => {
    expect(rankSmartActions('帮我打开网络设置', actions, (value) => value)[0]?.id).toBe('settings:network')
    expect(rankSmartActions('切换到深色主题', actions, (value) => value)[0]?.id).toBe('command:theme-dark')
    expect(rankSmartActions('检查更新', actions, (value) => value)[0]?.id).toBe('command:check-updates')
    expect(rankSmartActions('解码 jwt', actions, (value) => value)[0]?.id).toBe('smart:dev:jwt')
    expect(rankSmartActions('生成 uuid', actions, (value) => value)[0]?.id).toBe('smart:dev:uuid')
    expect(rankSmartActions('颜色转换', actions, (value) => value)[0]?.id).toBe('smart:dev:color')
    expect(rankSmartActions('渐变 css', actions, (value) => value)[0]?.id).toBe('smart:dev:css')
    expect(rankSmartActions('暂停剪贴板记录', actions, (value) => value)[0]?.id).toBe('command:clipboard-pause')
    expect(
      rankSmartActions('完全不存在的设置项', [
        {
          id: 'settings:search:完全不存在的设置项',
          group: 'settings',
          title: '在设置中搜索「完全不存在的设置项」',
          fallback: true
        }
      ])[0]?.id
    ).toBe('settings:search:完全不存在的设置项')
  })

  it('returns nothing for empty, single-character or unrelated queries', () => {
    expect(rankSmartActions('', actions)).toEqual([])
    expect(rankSmartActions('网', actions)).toEqual([])
    expect(rankSmartActions('完全不存在的随机词语', actions)).toEqual([])
  })

  it('respects the result limit and skips recent wrapper entries', () => {
    const limited = rankSmartActions('主题', actions, (value) => value, 1)
    expect(limited).toHaveLength(1)
    expect(limited[0].id.startsWith('command:theme-')).toBe(true)
    const filtered = rankSmartActions('主题', [
      { id: 'recent:command:theme-dark', recordId: 'command:theme-dark', group: 'recent', title: '切换到暗黑主题' },
      ...actions
    ])
    expect(filtered.some((item) => item.id.startsWith('recent:'))).toBe(false)
  })
})
