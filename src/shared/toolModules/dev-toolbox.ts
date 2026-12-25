import type { ToolModuleManifest } from './types.js'

export const devToolboxModule: ToolModuleManifest = {
  id: 'dev-toolbox',
  path: '/dev-toolbox',
  routeName: 'DevToolbox',
  name: '开发工具箱',
  description: 'JWT 解析、Hash/HMAC、UUID/ULID、颜色转换与 CSS 片段生成',
  keywords:
    '开发 工具箱 jwt token 解析 解码 hash hmac sha sha256 哈希 摘要 uuid ulid 唯一标识 颜色 配色 色板 hex rgb hsl css 渐变 阴影 毛玻璃 圆角',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>\n    </svg>',
  menuGroup: 'dev',
  trayGroup: 'tools',
  capabilities: [
    {
      id: 'jwt',
      order: 8,
      title: 'JWT 解析',
      description: '解析 JWT Header/Payload 与有效期，并校验 HS256/384/512 签名',
      group: 'dev',
      risk: 'read',
      surfaces: {
        page: { path: '/dev-toolbox' },
        skill: { name: 'toolbox', action: 'jwt' },
        cli: {
          command: 'jwt',
          usage: 'jwt [token] [--secret <key>]'
        },
        mcp: { tool: 'ntb_toolbox' }
      }
    },
    {
      id: 'hash',
      order: 9,
      title: 'Hash / HMAC',
      description: '计算 SHA-1/256/384/512 摘要与 HMAC 校验值',
      group: 'dev',
      risk: 'read',
      surfaces: {
        page: { path: '/dev-toolbox' },
        skill: { name: 'toolbox', action: 'hash' },
        cli: {
          command: 'hash',
          usage: 'hash [文本] [--algorithm sha256] [--secret <key>] [--output hex|base64]'
        },
        mcp: { tool: 'ntb_toolbox' }
      }
    },
    {
      id: 'uuid',
      order: 10,
      title: 'UUID / ULID',
      description: '批量生成 UUID v4 与 ULID 唯一标识',
      group: 'dev',
      risk: 'read',
      surfaces: {
        page: { path: '/dev-toolbox' },
        skill: { name: 'toolbox', action: 'uuid' },
        cli: {
          command: 'uuid',
          usage: 'uuid [--format uuid|ulid] [--count 1] [--uppercase]'
        },
        mcp: { tool: 'ntb_toolbox' }
      }
    },
    {
      id: 'color',
      order: 11,
      title: '颜色转换',
      description: 'HEX/RGB/HSL 颜色互转并生成 10 级色板',
      group: 'dev',
      risk: 'read',
      surfaces: {
        page: { path: '/dev-toolbox' },
        skill: { name: 'toolbox', action: 'color' },
        cli: {
          command: 'color',
          usage: 'color <HEX|RGB|HSL>'
        },
        mcp: { tool: 'ntb_toolbox' }
      }
    },
    {
      id: 'css',
      order: 12,
      title: 'CSS 片段生成',
      description: '生成渐变、阴影、毛玻璃与圆角 CSS 片段',
      group: 'dev',
      risk: 'read',
      surfaces: {
        page: { path: '/dev-toolbox' },
        skill: { name: 'toolbox', action: 'css' },
        cli: {
          command: 'css',
          usage: 'css <gradient|shadow|glass|radius> [--color #fff] [--blur 24] [--radius 12]'
        },
        mcp: { tool: 'ntb_toolbox' }
      }
    }
  ],
  skills: ['toolbox']
}
