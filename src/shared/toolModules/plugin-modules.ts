import type { ToolModuleManifest } from './types.js'

export const pluginModulesModule: ToolModuleManifest = {
  id: 'plugin-modules',
  path: '/plugin-modules',
  routeName: 'PluginModules',
  name: '插件模块',
  description: '浏览并打开插件提供的声明式模块页面',
  keywords: '插件 plugin 模块 module 扩展 extension 只读页面',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 13h-2a2 2 0 1 1 0-4h2V6a2 2 0 0 0-2-2h-3a2 2 0 1 0-4 0H8a2 2 0 0 0-2 2v3a2 2 0 1 0 0 4v3a2 2 0 0 0 2 2h3a2 2 0 1 1 4 0h3a2 2 0 0 0 2-2z"/></svg>',
  menuGroup: 'extensions',
  trayGroup: 'tools',
  core: true
}
