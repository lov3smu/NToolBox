import type { ToolModuleManifest } from './types.js'

export const homeModule: ToolModuleManifest = {
  id: 'home',
  path: '/',
  routeName: 'Dashboard',
  name: '首页',
  description: '工具集首页',
  keywords: '主页 概览 home dashboard 开始',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>\n      <polyline points="9 22 9 12 15 12 15 22"/>\n    </svg>',
  menuGroup: 'file',
  core: true
}
