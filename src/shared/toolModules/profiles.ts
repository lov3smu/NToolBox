import type { ToolModuleManifest } from './types.js'

export const profilesModule: ToolModuleManifest = {
  id: 'profiles',
  path: '/profiles',
  routeName: 'Profiles',
  name: '项目与环境',
  description: '按项目维护环境变量，集中管理密钥别名',
  keywords: '项目 project 环境 environment profile 变量 variable 凭据 credential 密钥 secret 别名 alias',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <rect x="3" y="4" width="7" height="7" rx="1.5"/>\n      <rect x="14" y="4" width="7" height="7" rx="1.5"/>\n      <rect x="3" y="14" width="7" height="7" rx="1.5"/>\n      <path d="M14 17.5h7"/>\n      <path d="M17.5 14v7"/>\n    </svg>',
  menuGroup: 'system',
  trayGroup: 'tools'
}
