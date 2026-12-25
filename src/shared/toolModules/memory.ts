import type { ToolModuleManifest } from './types.js'

export const memoryModule: ToolModuleManifest = {
  id: 'memory',
  path: '/memory',
  routeName: 'Memory',
  name: '外挂知识库',
  description: '管理与检索 AI 可引用的本地资料',
  keywords: '记忆 memory 知识库 knowledge rag 检索 资料',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <path d="M12 5a3 3 0 0 0-6 0 3 3 0 0 0-1 5.8A3.5 3.5 0 0 0 8 16.5V18a3 3 0 0 0 4 2.8"/>\n      <path d="M12 5a3 3 0 0 1 6 0 3 3 0 0 1 1 5.8 3.5 3.5 0 0 1-3 5.7V18a3 3 0 0 1-4 2.8"/>\n      <path d="M12 5v16"/>\n      <path d="M9 9h.01M15 9h.01M9.5 13h.01M14.5 13h.01"/>\n    </svg>',
  menuGroup: 'primary',
  trayGroup: 'tools',
  skills: ['knowledge-search', 'memory']
}
