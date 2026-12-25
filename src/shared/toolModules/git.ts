import type { ToolModuleManifest } from './types.js'

export const gitModule: ToolModuleManifest = {
  id: 'git',
  path: '/git',
  routeName: 'GitWorkbench',
  name: 'Git 工作台',
  description: '查看状态与差异、暂存、提交、分支与历史记录，并用 AI 生成提交信息',
  keywords: 'git 仓库 提交 commit diff 暂存 分支 branch 历史 log 版本控制',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="12" r="2"/><path d="M6 7v10M6 12h4a4 4 0 0 0 4-4v0"/></svg>',
  menuGroup: 'dev',
  trayGroup: 'tools',
  capabilities: [
    {
      id: 'git-workbench',
      order: 40,
      title: 'Git 工作台',
      description: '查看状态与差异、暂存/提交、管理分支、查看提交历史与 AI 生成提交信息',
      group: 'dev',
      risk: 'write',
      surfaces: {
        page: { path: '/git' },
        skill: { name: 'git-workbench' },
        cli: {
          command: 'git',
          usage:
            'git <status|diff|stage|unstage|commit|branches|create-branch|checkout|log|show|generate-message> [--path <dir>] [--file <path>] [--message <text>]'
        },
        mcp: { tool: 'ntb_git' }
      }
    }
  ],
  skills: ['git-workbench']
}
