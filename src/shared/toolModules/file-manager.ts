import type { ToolModuleManifest } from './types.js'

export const fileManagerModule: ToolModuleManifest = {
  id: 'file-manager',
  path: '/file-manager',
  routeName: 'FileManager',
  name: '文件管理器',
  description: '便捷的文件管理工具',
  keywords: '文件 file 目录 folder 浏览 explorer 管理',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>\n    </svg>',
  menuGroup: 'file',
  trayGroup: 'top',
  skills: ['file-ops']
}
