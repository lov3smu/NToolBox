import type { ToolModuleManifest } from './types.js'

export const activityModule: ToolModuleManifest = {
  id: 'activity',
  path: '/activity',
  routeName: 'ActivityTimeline',
  name: '活动时间线',
  description: '聚合查询、上传、备份、AI 运行与文件改动',
  keywords: '活动 activity 时间线 timeline 审计 audit 历史 history 记录',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <circle cx="12" cy="12" r="9"/>\n      <polyline points="12 7 12 12 16 14"/>\n    </svg>',
  menuGroup: 'system',
  trayGroup: 'tools'
}
