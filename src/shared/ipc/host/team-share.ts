import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    workOutputsExportShare: 'work-outputs-export-share',
    teamShareExport: 'team-share-export',
    teamShareExportOutputs: 'team-share-export-outputs',
    teamShareSigningStatus: 'team-share-signing-status',
    teamShareSigningGenerate: 'team-share-signing-generate',
    teamSharePreview: 'team-share-preview',
    teamShareApply: 'team-share-apply'
  },
  methods: [
    ['workOutputsExportShare', { success: false, error: 'API not available' }],
    ['teamShareExport', { success: false, error: 'API not available' }],
    ['teamShareExportOutputs', { success: false, error: 'API not available' }],
    ['teamShareSigningStatus', { configured: false, publicKey: '', keyId: '' }],
    ['teamShareSigningGenerate', { success: false, error: 'API not available' }],
    ['teamSharePreview', { success: false, error: 'API not available' }],
    ['teamShareApply', { success: false, error: 'API not available' }]
  ]
}
