import type { ToolModuleManifest } from './types.js'

export const chatModule: ToolModuleManifest = {
  id: 'chat',
  path: '/chat',
  routeName: 'Chat',
  name: 'AI助手',
  description: '多模型 Agent 对话与工具调用',
  keywords: 'ai 助手 assistant 对话 chat agent 大模型 llm 工具调用',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>\n    </svg>',
  menuGroup: 'primary',
  trayGroup: 'top',
  skills: ['subagent'],
  capabilities: [
    {
      id: 'subagent',
      title: '多智能体编排',
      description: '主 Agent 并行委派受限只读子任务，汇总子任务状态与结果',
      group: 'primary',
      risk: 'read',
      surfaces: {
        page: { path: '/chat' },
        skill: { name: 'subagent' },
        cli: {
          command: 'subagent',
          usage:
            'subagent <任务> | --tasks \'["任务1","任务2"]\' [--context 背景] [--domains web,knowledge,database,utility] [--concurrency 3] [--timeout 120] [--token-budget 30000]'
        },
        mcp: { tool: 'ntb_subagent' }
      }
    }
  ],
  dependencies: ['http-client']
}
