import type { ToolModuleManifest } from './types.js'

export const jsonParserModule: ToolModuleManifest = {
  id: 'json-parser',
  path: '/json-parser',
  routeName: 'JsonParser',
  name: 'JSON解析器',
  description: 'JSON格式化与校验工具',
  keywords: 'json 格式化 format 校验 validate 美化 beautify 解析',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <polyline points="4 7 4 4 20 4 20 7"/>\n      <polyline points="4 17 4 20 20 20 20 17"/>\n      <line x1="9" y1="12" x2="15" y2="12"/>\n    </svg>',
  menuGroup: 'dev',
  trayGroup: 'tools',
  capabilities: [
    {
      id: 'json',
      order: 6,
      title: 'JSON 解析器',
      description: 'JSON 格式化、校验与路径解析',
      group: 'dev',
      risk: 'read',
      surfaces: {
        page: { path: '/json-parser' },
        skill: { name: 'toolbox', action: 'json' },
        cli: {
          command: 'json',
          usage: 'json [JSON 文本|-] [--file a.json] [--indent 2] [--compact]'
        },
        mcp: { tool: 'ntb_toolbox' }
      }
    }
  ],
  skills: ['toolbox']
}
