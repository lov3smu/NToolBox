import type { ToolModuleManifest } from './types.js'

export const textDiffModule: ToolModuleManifest = {
  id: 'text-diff',
  path: '/text-diff',
  routeName: 'TextDiff',
  name: '文本对比',
  description: '按行比较两段文本差异',
  keywords: '对比 diff 比较 compare 差异 文本',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <rect x="3" y="4" width="7" height="16" rx="1"/>\n      <rect x="14" y="4" width="7" height="16" rx="1"/>\n      <path d="M6 9h1M6 13h1M17 9h1M17 13h1"/>\n    </svg>',
  menuGroup: 'dev',
  trayGroup: 'tools',
  capabilities: [
    {
      id: 'diff',
      order: 4,
      title: '文本对比',
      description: '按行比较两段文本差异',
      group: 'dev',
      risk: 'read',
      surfaces: {
        page: { path: '/text-diff' },
        skill: { name: 'toolbox', action: 'diff' },
        cli: {
          command: 'diff',
          usage: 'diff <左文件|-> <右文件|-> [--ignore-case] [--ignore-whitespace] [--limit 200]'
        },
        mcp: { tool: 'ntb_toolbox' }
      }
    }
  ],
  skills: ['toolbox']
}
