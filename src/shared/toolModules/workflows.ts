import type { ToolModuleManifest } from './types.js'

export const workflowsModule: ToolModuleManifest = {
  id: 'workflows',
  path: '/workflows',
  routeName: 'Workflows',
  name: '工作流',
  description: '可视化编排 Recipe、AI、HTTP、条件与 Agent 节点，支持重试、超时与运行记录',
  keywords: '工作流 流程 dag 编排 自动化 workflow 节点 条件 重试 超时',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="9" width="6" height="6" rx="1"/><rect x="3" y="15" width="6" height="6" rx="1"/><path d="M9 6h3a3 3 0 0 1 3 3v0M9 18h3a3 3 0 0 0 3-3v0"/></svg>',
  menuGroup: 'system',
  trayGroup: 'tools',
  capabilities: [
    {
      id: 'workflow',
      order: 30,
      title: '工作流 DAG',
      description: '编排并运行多节点工作流，支持依赖、条件、重试、超时与运行记录',
      group: 'system',
      risk: 'write',
      surfaces: {
        page: { path: '/workflows' },
        skill: { name: 'workflow', action: 'run' },
        cli: {
          command: 'workflow',
          usage: 'workflow <list|run|save|runs|get|delete|cancel> [id] [--input <text>] [--workspace <dir>]'
        },
        mcp: { tool: 'ntb_workflow' }
      }
    }
  ],
  skills: ['workflow']
}
