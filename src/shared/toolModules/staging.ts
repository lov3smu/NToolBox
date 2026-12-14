import type { ToolModuleManifest } from './types.js'

export const stagingModule: ToolModuleManifest = {
  id: 'staging',
  path: '/staging',
  routeName: 'Staging',
  name: '暂存架',
  description: '临时收集各工具内容，再发送到任意工具',
  keywords: '暂存 staging shelf 收集 collect 中转 剪贴板 clipboard 送出 send',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <polyline points="21 8 21 21 3 21 3 8"/>\n      <rect x="1" y="3" width="22" height="5"/>\n      <line x1="10" y1="12" x2="14" y2="12"/>\n    </svg>',
  menuGroup: 'content',
  trayGroup: 'tools'
}
