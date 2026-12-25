import type { ToolModuleManifest } from './types.js'

export const cronModule: ToolModuleManifest = {
  id: 'cron',
  path: '/cron',
  routeName: 'Cron',
  name: 'Cron表达式生成器',
  description: '可视化生成定时任务表达式',
  keywords: 'cron 定时 schedule 任务 task 表达式 计划',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <circle cx="12" cy="12" r="10"/>\n      <polyline points="12 6 12 12 16 14"/>\n    </svg>',
  menuGroup: 'dev',
  trayGroup: 'tools',
  skills: ['cron']
}
