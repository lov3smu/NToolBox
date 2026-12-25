import type { ToolModuleManifest } from './types.js'

export const imageHostingModule: ToolModuleManifest = {
  id: 'image-hosting',
  path: '/image-hosting',
  routeName: 'ImageHosting',
  name: '图床',
  description: '图片上传到 GitHub、七牛云等图床',
  keywords: '图床 image host 上传 upload cdn github 七牛 图片',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <path d="M12 16V4"/>\n      <path d="m7 9 5-5 5 5"/>\n      <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>\n    </svg>',
  menuGroup: 'system',
  trayGroup: 'tools'
}
