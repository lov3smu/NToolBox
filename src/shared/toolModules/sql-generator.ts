import type { ToolModuleManifest } from './types.js'

export const sqlGeneratorModule: ToolModuleManifest = {
  id: 'sql-generator',
  path: '/sql-generator',
  routeName: 'SqlGenerator',
  name: 'SQL脚本生成',
  description: '快速生成规范化的SQL脚本文件',
  keywords: 'sql 脚本 script ddl dml 迁移 migration 生成 generate',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <ellipse cx="12" cy="5" rx="9" ry="3"/>\n      <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/>\n      <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>\n    </svg>',
  menuGroup: 'primary',
  trayGroup: 'tools',
  dependencies: ['file-manager'],
  skills: ['sql-script']
}
