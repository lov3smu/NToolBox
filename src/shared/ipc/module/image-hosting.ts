import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    imageHostState: 'image-host-state',
    imageHostSaveSettings: 'image-host-save-settings',
    imageHostSelectFiles: 'image-host-select-files',
    imageHostUpload: 'image-host-upload',
    imageHostUploadClipboard: 'image-host-upload-clipboard',
    imageHostUploadData: 'image-host-upload-data',
    imageHostTest: 'image-host-test',
    imageHostClearHistory: 'image-host-clear-history',
    imageHostRemoveHistory: 'image-host-remove-history'
  },
  methods: [
    ['imageHostState', { settings: null, historyLimit: 0, history: { items: [], total: 0, hasMore: false } }],
    ['imageHostSaveSettings', { success: false }],
    ['imageHostSelectFiles', { canceled: true, paths: [] }],
    ['imageHostUpload', { success: false, results: [], history: [], error: 'API not available' }],
    ['imageHostUploadClipboard', { success: false, results: [], history: [], error: 'API not available' }],
    ['imageHostUploadData', { success: false, results: [], history: [], error: 'API not available' }],
    ['imageHostTest', { success: false, message: 'API not available' }],
    ['imageHostClearHistory', { success: false, history: [] }],
    ['imageHostRemoveHistory', { success: false, history: [] }]
  ]
}
