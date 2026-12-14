import type { ToolModuleManifest } from './types.js'

export const scheduledTasksModule: ToolModuleManifest = {
  id: 'scheduled-tasks',
  path: '/scheduled-tasks',
  routeName: 'ScheduledTasks',
  name: '计划任务',
  description: '定时执行 HTTP 请求、Recipe 与剪贴板清理',
  keywords: '计划任务 schedule cron 定时 timer 自动 automatic 后台 background',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <circle cx="12" cy="12" r="10"/>\n      <path d="M12 6v6l4 2"/>\n    </svg>',
  menuGroup: 'system',
  trayGroup: 'tools'
}
