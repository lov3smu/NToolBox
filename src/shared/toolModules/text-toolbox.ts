import { TEXT_OPERATIONS } from '../textTools.js'
import type { ToolModuleManifest } from './types.js'

export const textToolboxModule: ToolModuleManifest = {
  id: 'text-toolbox',
  path: '/text-toolbox',
  routeName: 'TextToolbox',
  name: '文本工具箱',
  description: '大小写、行处理与空白清理',
  keywords: '文本 text 大小写 case 行 lines 空白 清理',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <path d="M4 7V4h16v3"/>\n      <path d="M9 20h6"/>\n      <path d="M12 4v16"/>\n      <path d="M17 14h4"/>\n      <path d="M19 12v4"/>\n    </svg>',
  menuGroup: 'content',
  trayGroup: 'tools',
  capabilities: [
    {
      id: 'text',
      order: 2,
      title: '文本工具箱',
      description: '大小写、行处理与空白清理等文本转换',
      group: 'content',
      risk: 'read',
      surfaces: {
        page: { path: '/text-toolbox' },
        skill: { name: 'toolbox', action: 'text' },
        cli: {
          command: 'text',
          usage: `text <${TEXT_OPERATIONS.map((operation) => operation.id).join('|')}> [文本]`
        },
        mcp: { tool: 'ntb_toolbox' }
      }
    }
  ],
  skills: ['toolbox']
}
