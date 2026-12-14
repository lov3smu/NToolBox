import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    draftList: 'draft-list',
    draftSave: 'draft-save',
    draftRemove: 'draft-remove',
    draftImport: 'draft-import'
  },
  methods: [
    ['draftList', { items: [], total: 0, hasMore: false }],
    ['draftSave', { success: false }],
    ['draftRemove', { success: false }],
    ['draftImport', { success: false, imported: 0 }]
  ]
}
