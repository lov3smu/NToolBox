import type { ToolModuleManifest } from './types.js'

export const automationModule: ToolModuleManifest = {
  id: 'automation',
  path: '/automation',
  routeName: 'Automation',
  name: '本地自动化',
  description: '按事件触发 Recipe、AI 与 HTTP 动作',
  keywords: '自动化 automation 触发 trigger 事件 event 规则 rule 响应式 reactive',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <path d="M13 2 4 14h6l-1 8 9-12h-6z"/>\n    </svg>',
  menuGroup: 'system',
  trayGroup: 'tools'
}
