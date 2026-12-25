import type { ToolModuleManifest } from './types.js'

export const yamlEditorModule: ToolModuleManifest = {
  id: 'yaml-editor',
  path: '/yaml-editor',
  routeName: 'YamlEditor',
  name: 'YAML编辑器',
  description: 'YAML格式编辑与校验',
  keywords: 'yaml yml 配置 config 校验 validate 格式',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>\n      <polyline points="14 2 14 8 20 8"/>\n      <line x1="16" y1="13" x2="8" y2="13"/>\n      <line x1="16" y1="17" x2="8" y2="17"/>\n    </svg>',
  menuGroup: 'dev',
  trayGroup: 'tools',
  capabilities: [
    {
      id: 'yaml',
      order: 7,
      title: 'YAML 编辑器',
      description: 'YAML 格式化、校验与转 JSON',
      group: 'dev',
      risk: 'read',
      surfaces: {
        page: { path: '/yaml-editor' },
        skill: { name: 'toolbox', action: 'yaml' },
        mcp: { tool: 'ntb_toolbox' }
      }
    }
  ],
  skills: ['toolbox']
}
