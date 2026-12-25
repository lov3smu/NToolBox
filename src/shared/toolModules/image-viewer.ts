import type { ToolModuleManifest } from './types.js'

export const imageViewerModule: ToolModuleManifest = {
  id: 'image-viewer',
  path: '/image-viewer',
  routeName: 'ImageViewer',
  name: '图片浏览器',
  description: '浏览本地图片，支持缩放、平移与旋转',
  keywords: '图片 image 照片 photo 浏览 viewer 缩放 zoom',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <rect x="3" y="3" width="18" height="18" rx="2"/>\n      <circle cx="8.5" cy="8.5" r="1.5"/>\n      <path d="m21 15-5-5L5 21"/>\n    </svg>',
  menuGroup: 'file'
}
