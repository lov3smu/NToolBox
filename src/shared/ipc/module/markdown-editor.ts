import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    mdOpenDocument: 'md-open-document',
    mdOpenDirectory: 'md-open-directory',
    mdListDirectory: 'md-list-directory',
    mdListRecents: 'md-list-recents',
    mdClearRecents: 'md-clear-recents',
    mdReadDocument: 'md-read-document',
    mdSaveDocument: 'md-save-document',
    mdSaveDocumentAs: 'md-save-document-as'
  },
  methods: [
    ['mdOpenDocument', { canceled: true, recents: [] }],
    ['mdOpenDirectory', { canceled: true, folders: [] }],
    ['mdListDirectory', { success: false, error: 'API not available' }],
    ['mdListRecents', { recents: [] }],
    ['mdClearRecents', { success: false, error: 'API not available' }],
    ['mdReadDocument', { success: false, error: 'API not available' }],
    ['mdSaveDocument', { success: false, error: 'API not available' }],
    ['mdSaveDocumentAs', { canceled: true }]
  ]
}
