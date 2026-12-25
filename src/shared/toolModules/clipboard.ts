import type { ToolModuleManifest } from './types.js'

export const clipboardModule: ToolModuleManifest = {
  id: 'clipboard',
  path: '/clipboard',
  routeName: 'Clipboard',
  name: '剪贴板管理',
  description: '记录并管理剪贴板文本与图片',
  keywords: '剪贴板 clipboard 复制 copy 粘贴 paste 历史 history',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <rect x="8" y="2" width="8" height="4" rx="1"/>\n      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>\n      <path d="M8 11h8M8 15h5"/>\n    </svg>',
  menuGroup: 'system',
  trayGroup: 'tools'
}
