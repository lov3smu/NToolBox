import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    workflowList: 'workflow-list',
    workflowSave: 'workflow-save',
    workflowDelete: 'workflow-delete',
    workflowRun: 'workflow-run',
    workflowRunCancel: 'workflow-run-cancel',
    workflowRunList: 'workflow-run-list',
    workflowRunGet: 'workflow-run-get',
    workflowRunClear: 'workflow-run-clear'
  },
  methods: [
    ['workflowList', { success: false, workflows: [], runs: [], error: 'API not available' }],
    ['workflowSave', { success: false, error: 'API not available' }],
    ['workflowDelete', { success: false, error: 'API not available' }],
    ['workflowRun', { success: false, error: 'API not available' }],
    ['workflowRunCancel', { success: false, error: 'API not available' }],
    ['workflowRunList', { success: true, runs: [] }],
    ['workflowRunGet', { success: false, run: null, error: 'API not available' }],
    ['workflowRunClear', { success: false, error: 'API not available' }]
  ]
}
