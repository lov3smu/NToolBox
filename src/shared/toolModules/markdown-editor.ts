import type { ToolModuleManifest } from './types.js'

export const markdownEditorModule: ToolModuleManifest = {
  id: 'markdown-editor',
  path: '/markdown-editor',
  routeName: 'MarkdownEditor',
  name: 'Markdown编辑器',
  description: 'Markdown 实时预览与主题定制',
  keywords: 'markdown md 文档 doc 预览 preview 写作',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>\n      <polyline points="14 2 14 8 20 8"/>\n      <path d="M7 16v-5l2.5 3L12 11v5"/>\n      <path d="M16 12v4M14.5 14.5 16 16l1.5-1.5"/>\n    </svg>',
  menuGroup: 'content',
  trayGroup: 'tools',
  dependencies: ['image-hosting']
}
