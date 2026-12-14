import type { ToolModuleManifest } from './types.js'

export const recipesModule: ToolModuleManifest = {
  id: 'recipes',
  path: '/recipes',
  routeName: 'Recipes',
  name: '链式 Recipe',
  description: '把编码转换与文本处理串联成可复用的处理链',
  keywords: 'recipe 链 chain 流程 pipeline 编码 codec 文本处理 transform 批量',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <rect x="3" y="3" width="6" height="6" rx="1"/>\n      <rect x="15" y="15" width="6" height="6" rx="1"/>\n      <path d="M9 6h6a3 3 0 0 1 3 3v6"/>\n    </svg>',
  menuGroup: 'content',
  trayGroup: 'tools'
}
