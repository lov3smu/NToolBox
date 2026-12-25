import type { ToolModuleManifest } from './types.js'

export const terminalModule: ToolModuleManifest = {
  id: 'terminal',
  path: '/terminal',
  routeName: 'Terminal',
  name: '终端',
  description: '本地多标签 Shell 终端（PTY）',
  keywords: '终端 terminal shell 命令行 pty bash zsh cmd powershell 控制台 console',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <rect x="3" y="4" width="18" height="16" rx="2"/>\n      <polyline points="7 9 10 12 7 15"/>\n      <line x1="12" y1="15" x2="17" y2="15"/>\n    </svg>',
  menuGroup: 'primary',
  trayGroup: 'tools',
  skills: ['run-command']
}
