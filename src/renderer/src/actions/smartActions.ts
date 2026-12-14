import { iconSvg } from '@/icons'
import { t } from '@/i18n'
import { rankSmartActions } from '@shared/smartSearch'

const SMART_DEV_LIMIT = 3

export function buildSmartActions({
  allActions = [],
  searchQuery = '',
  navigate,
  translate = t,
  limit = SMART_DEV_LIMIT
}) {
  const query = String(searchQuery || '').trim()
  if (!query) return []
  const devActions = [
    {
      id: 'smart:dev:jwt',
      group: 'smart',
      categoryLabel: '开发小工具',
      title: 'JWT 解析',
      subtitle: '打开开发工具箱',
      icon: iconSvg('key'),
      keywords: 'jwt token 令牌 解码 解析 校验 签名 hmac hs256 hs384 hs512 开发',
      risk: 'read',
      boost: 4,
      run: () => navigate({ path: '/dev-toolbox', query: { tab: 'jwt' } })
    },
    {
      id: 'smart:dev:hash',
      group: 'smart',
      categoryLabel: '开发小工具',
      title: 'Hash / HMAC',
      subtitle: '打开开发工具箱',
      icon: iconSvg('lock'),
      keywords: 'hash hmac sha1 sha256 sha384 sha512 哈希 摘要 计算 校验 加密 开发',
      risk: 'read',
      boost: 4,
      run: () => navigate({ path: '/dev-toolbox', query: { tab: 'hash' } })
    },
    {
      id: 'smart:dev:uuid',
      group: 'smart',
      categoryLabel: '开发小工具',
      title: 'UUID / ULID',
      subtitle: '打开开发工具箱',
      icon: iconSvg('key-generate'),
      keywords: 'uuid ulid 标识符 批量 生成 随机 id 开发',
      risk: 'read',
      boost: 4,
      run: () => navigate({ path: '/dev-toolbox', query: { tab: 'uuid' } })
    },
    {
      id: 'smart:dev:color',
      group: 'smart',
      categoryLabel: '开发小工具',
      title: '颜色转换',
      subtitle: '打开开发工具箱',
      icon: iconSvg('tag'),
      keywords: 'color 颜色 配色 hex rgb hsl 色板 palette 转换 开发',
      risk: 'read',
      boost: 4,
      run: () => navigate({ path: '/dev-toolbox', query: { tab: 'color' } })
    },
    {
      id: 'smart:dev:css',
      group: 'smart',
      categoryLabel: '开发小工具',
      title: 'CSS 生成',
      subtitle: '打开开发工具箱',
      icon: iconSvg('code'),
      keywords: 'css 渐变 gradient 阴影 shadow 毛玻璃 glass 圆角 radius 样式 片段 生成 开发',
      risk: 'read',
      boost: 4,
      run: () => navigate({ path: '/dev-toolbox', query: { tab: 'css' } })
    }
  ]
  const candidates = [
    ...devActions,
    ...(Array.isArray(allActions) ? allActions : []).filter(
      (action) => action && action.group !== 'recent' && action.group !== 'smart'
    )
  ]
  const ranked = rankSmartActions(query, candidates, translate, limit)
  return ranked.map((action) => {
    if (String(action.id).startsWith('smart:dev:')) return action
    return {
      ...action,
      id: `smart:${action.id}`,
      recordId: action.id,
      group: 'smart',
      risk: action.risk || 'read'
    }
  })
}
