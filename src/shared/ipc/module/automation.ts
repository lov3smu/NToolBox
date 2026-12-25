import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    automationList: 'automation-list',
    automationSaveRule: 'automation-rule-save',
    automationDeleteRule: 'automation-rule-delete',
    automationClearRuns: 'automation-runs-clear'
  },
  methods: [
    ['automationList', { success: false, rules: [], runs: [], error: 'API not available' }],
    ['automationSaveRule', { success: false, error: 'API not available' }],
    ['automationDeleteRule', { success: false, error: 'API not available' }],
    ['automationClearRuns', { success: false, error: 'API not available' }]
  ]
}
