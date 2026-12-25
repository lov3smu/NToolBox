import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    storageStats: 'storage-stats',
    storageVacuum: 'storage-vacuum',
    diagnosticsExport: 'diagnostics-export',
    appBackupCreate: 'app-backup-create',
    appBackupInspect: 'app-backup-inspect',
    appBackupRestore: 'app-backup-restore'
  },
  methods: [
    ['storageStats', { success: false, error: 'API not available' }],
    ['storageVacuum', { success: false, error: 'API not available' }],
    ['diagnosticsExport', { success: false, canceled: true }],
    ['appBackupCreate', { success: false, canceled: false }],
    ['appBackupInspect', { success: false, canceled: false }],
    ['appBackupRestore', { success: false }]
  ]
}
