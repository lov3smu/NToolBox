import { API_UNAVAILABLE } from '../core.js'
import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    terminalListShells: 'terminal-list-shells',
    terminalCreate: 'terminal-create',
    terminalWrite: 'terminal-write',
    terminalResize: 'terminal-resize',
    terminalKill: 'terminal-kill',
    terminalCloseAll: 'terminal-close-all'
  },
  methods: [
    ['terminalListShells', { shells: [], defaultShell: '' }],
    ['terminalCreate', API_UNAVAILABLE],
    ['terminalWrite', false],
    ['terminalResize', false],
    ['terminalKill', false],
    ['terminalCloseAll', false]
  ],
  events: {
    terminalData: 'terminal-data',
    terminalExit: 'terminal-exit'
  },
  listeners: [
    ['onTerminalData', 'terminalData'],
    ['onTerminalExit', 'terminalExit']
  ]
}
