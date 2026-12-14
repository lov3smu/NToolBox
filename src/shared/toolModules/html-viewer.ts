import type { ToolModuleManifest } from './types.js'

export const htmlViewerModule: ToolModuleManifest = {
  id: 'html-viewer',
  path: '/html-viewer',
  routeName: 'HtmlViewer',
  name: 'HTML查看器',
  description: 'HTML代码实时预览',
  keywords: 'html 预览 preview 网页 web 代码',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <polyline points="16 18 22 12 16 6"/>\n      <polyline points="8 6 2 12 8 18"/>\n    </svg>',
  menuGroup: 'dev',
  trayGroup: 'tools'
}
