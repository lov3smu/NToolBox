import { CODEC_MODES } from '../codec.js'
import type { ToolModuleManifest } from './types.js'

export const codecModule: ToolModuleManifest = {
  id: 'codec',
  path: '/codec',
  routeName: 'Codec',
  name: '编码转换',
  description: 'Base64、URL、HTML、Hex 与 JSON 互转',
  keywords: '编码 encoding 解码 decode base64 url hex 转码 转换',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <path d="m16 3 4 4-4 4"/>\n      <path d="M20 7H4"/>\n      <path d="m8 21-4-4 4-4"/>\n      <path d="M4 17h16"/>\n    </svg>',
  menuGroup: 'dev',
  trayGroup: 'tools',
  capabilities: [
    {
      id: 'codec',
      order: 1,
      title: '编码转换',
      description: 'Base64、URL、HTML 实体、Unicode、Hex 与 JSON 双向转换',
      group: 'dev',
      risk: 'read',
      surfaces: {
        page: { path: '/codec' },
        skill: { name: 'toolbox', action: 'codec' },
        cli: {
          command: 'codec',
          usage: `codec <${CODEC_MODES.map((mode) => mode.id).join('|')}> [文本] [--decode]`
        },
        mcp: { tool: 'ntb_toolbox' }
      }
    }
  ],
  skills: ['toolbox']
}
