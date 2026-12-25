import type { ToolModuleManifest } from './types.js'

export const passwordManagerModule: ToolModuleManifest = {
  id: 'password-manager',
  path: '/password-manager',
  routeName: 'PasswordManager',
  name: '密码管理',
  description: '加密保存分组密码与登录信息',
  keywords: '密码 password 保险库 vault 凭据 credential 登录 login 加密',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <path d="M12 3 5 6v5.5c0 4.6 2.9 7.6 7 9.5 4.1-1.9 7-4.9 7-9.5V6l-7-3z"/>\n      <circle cx="12" cy="10" r="1.8"/>\n      <path d="M12 11.8V15"/>\n    </svg>',
  menuGroup: 'system',
  trayGroup: 'tools',
  skills: ['password']
}
