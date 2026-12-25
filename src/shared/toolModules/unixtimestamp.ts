import type { ToolModuleManifest } from './types.js'

export const unixtimestampModule: ToolModuleManifest = {
  id: 'unixtimestamp',
  path: '/unixtimestamp',
  routeName: 'UnixTimestamp',
  name: '时间戳转换',
  description: 'Unix时间戳与日期互转',
  keywords: '时间戳 timestamp unix 日期 date 时间 time 转换',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>\n      <line x1="16" y1="2" x2="16" y2="6"/>\n      <line x1="8" y1="2" x2="8" y2="6"/>\n      <line x1="3" y1="10" x2="21" y2="10"/>\n    </svg>',
  menuGroup: 'dev',
  trayGroup: 'tools',
  capabilities: [
    {
      id: 'timestamp',
      order: 5,
      title: '时间戳转换',
      description: 'Unix 时间戳与日期时间互转',
      group: 'dev',
      risk: 'read',
      surfaces: {
        page: { path: '/unixtimestamp' },
        skill: { name: 'timestamp' },
        cli: {
          command: 'timestamp',
          usage: 'timestamp [时间戳|日期|now] [--tz Asia/Shanghai] [--date "2024-01-01 12:00:00"]'
        },
        mcp: { tool: 'ntb_timestamp' }
      }
    }
  ],
  skills: ['timestamp']
}
