import type { ToolModuleManifest } from './types.js'

export const marketModule: ToolModuleManifest = {
  id: 'market',
  path: '/market',
  routeName: 'Market',
  name: '扩展',
  description: '插件、技能与连接器市场',
  keywords: '扩展 extension 插件 plugin 技能 skill 连接器 connector mcp 市场 market',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <path d="M3 9h18l-1.5 11.5a2 2 0 0 1-2 1.5H6.5a2 2 0 0 1-2-1.5z"/>\n      <path d="M3 9l2-5h14l2 5"/>\n      <path d="M9 13a3 3 0 0 0 6 0"/>\n    </svg>',
  menuGroup: 'extensions',
  core: true
}
