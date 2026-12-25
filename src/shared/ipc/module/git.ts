import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    gitStatus: 'git-status',
    gitDiff: 'git-diff',
    gitStage: 'git-stage',
    gitUnstage: 'git-unstage',
    gitCommit: 'git-commit',
    gitBranches: 'git-branches',
    gitCreateBranch: 'git-create-branch',
    gitCheckoutBranch: 'git-checkout-branch',
    gitLog: 'git-log',
    gitCommitShow: 'git-commit-show',
    gitGenerateMessage: 'git-generate-message'
  },
  methods: [
    ['gitStatus', { success: false, error: 'API not available' }],
    ['gitDiff', { success: false, error: 'API not available' }],
    ['gitStage', { success: false, error: 'API not available' }],
    ['gitUnstage', { success: false, error: 'API not available' }],
    ['gitCommit', { success: false, error: 'API not available' }],
    ['gitBranches', { success: false, error: 'API not available' }],
    ['gitCreateBranch', { success: false, error: 'API not available' }],
    ['gitCheckoutBranch', { success: false, error: 'API not available' }],
    ['gitLog', { success: false, commits: [], error: 'API not available' }],
    ['gitCommitShow', { success: false, error: 'API not available' }],
    ['gitGenerateMessage', { success: false, error: 'API not available' }]
  ]
}
