import type { ToolModuleManifest } from './types.js'

export const regexTesterModule: ToolModuleManifest = {
  id: 'regex-tester',
  path: '/regex-tester',
  routeName: 'RegexTester',
  name: '正则测试器',
  description: '实时验证表达式与匹配结果',
  keywords: '正则 regex 表达式 匹配 match 测试',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <path d="M17 3v10"/>\n      <path d="m12.67 5.5 8.66 5"/>\n      <path d="m12.67 10.5 8.66-5"/>\n      <circle cx="7" cy="17" r="2"/>\n      <path d="M7 19v2"/>\n    </svg>',
  menuGroup: 'dev',
  trayGroup: 'tools',
  capabilities: [
    {
      id: 'regex',
      order: 3,
      title: '正则测试器',
      description: '实时验证正则表达式与匹配结果',
      group: 'dev',
      risk: 'read',
      surfaces: {
        page: { path: '/regex-tester' },
        skill: { name: 'toolbox', action: 'regex' },
        cli: { command: 'regex', usage: 'regex <正则> [文本] [--flags i] [--limit 100]' },
        mcp: { tool: 'ntb_toolbox' }
      }
    }
  ],
  skills: ['toolbox']
}
