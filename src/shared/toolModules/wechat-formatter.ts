import type { ToolModuleManifest } from './types.js'

export const wechatFormatterModule: ToolModuleManifest = {
  id: 'wechat-formatter',
  path: '/wechat-formatter',
  routeName: 'WechatFormatter',
  name: '公众号文章排版',
  description: 'Markdown 一键排版并复制到公众号',
  keywords: '公众号 wechat 微信 排版 format markdown 文章',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <rect x="3" y="3" width="18" height="18" rx="3"/>\n      <path d="M7 8h10M7 12h6M7 16h8"/>\n    </svg>',
  menuGroup: 'content',
  trayGroup: 'tools'
}
