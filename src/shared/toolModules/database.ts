import type { ToolModuleManifest } from './types.js'

export const databaseModule: ToolModuleManifest = {
  id: 'database',
  path: '/database',
  routeName: 'Database',
  name: '数据库客户端',
  description: 'MySQL、PostgreSQL、SQLite 连接、查询、ER 图与数据传输',
  keywords: '数据库 database mysql postgres postgresql pg sqlite sql 查询 query 表 table 连接 connection 引擎 engine',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <ellipse cx="12" cy="5" rx="9" ry="3"/>\n      <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/>\n      <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>\n    </svg>',
  menuGroup: 'primary',
  trayGroup: 'tools',
  skills: ['db-connect', 'db-query', 'db-schema']
}
