import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    httpRequest: 'http-request',
    httpStateLoad: 'http-state-load',
    httpStateSave: 'http-state-save',
    httpHistorySave: 'http-history-save'
  },
  methods: [
    ['httpRequest', { success: false, status: 0, elapsedMs: 0, error: 'API not available' }],
    ['httpStateLoad', { success: false, state: null, history: [] }],
    ['httpStateSave', false],
    ['httpHistorySave', false]
  ]
}
