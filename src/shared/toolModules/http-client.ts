import type { ToolModuleManifest } from './types.js'

export const httpClientModule: ToolModuleManifest = {
  id: 'http-client',
  path: '/http-client',
  routeName: 'HttpClient',
  name: 'HTTP 客户端',
  description: '发送 HTTP 请求并查看响应',
  keywords: 'http 请求 request api rest 接口 调试 postman',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <circle cx="12" cy="12" r="10"/>\n      <path d="M2 12h20"/>\n      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>\n    </svg>',
  menuGroup: 'dev',
  trayGroup: 'tools',
  skills: ['http-request']
}
