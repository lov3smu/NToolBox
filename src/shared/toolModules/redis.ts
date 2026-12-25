import type { ToolModuleManifest } from './types.js'

export const redisModule: ToolModuleManifest = {
  id: 'redis',
  path: '/redis',
  routeName: 'Redis',
  name: 'Redis 客户端',
  description: '键浏览、值编辑、命令控制台、发布订阅与服务器信息',
  keywords: 'redis 缓存 cache kv 键 key 值 value 发布订阅 pubsub 订阅 subscribe 命令 command 控制台 console',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <path d="M12 2 3 6.5l9 4.5 9-4.5z"/>\n      <path d="m3 11 9 4.5 9-4.5"/>\n      <path d="m3 15.5 9 4.5 9-4.5"/>\n    </svg>',
  menuGroup: 'primary',
  trayGroup: 'tools',
  skills: ['redis']
}
