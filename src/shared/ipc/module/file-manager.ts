import { API_UNAVAILABLE } from '../core.js'
import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    readDirectory: 'read-directory',
    searchDirectory: 'search-directory',
    createDirectory: 'create-directory',
    renameEntry: 'rename-entry',
    deleteEntry: 'delete-entry',
    moveEntry: 'move-entry',
    getItemInfo: 'get-item-info',
    readTextDocument: 'read-text-document'
  },
  methods: [
    ['readDirectory', API_UNAVAILABLE],
    ['searchDirectory', API_UNAVAILABLE],
    ['createDirectory', API_UNAVAILABLE],
    ['renameEntry', API_UNAVAILABLE],
    ['deleteEntry', API_UNAVAILABLE],
    ['moveEntry', API_UNAVAILABLE],
    ['getItemInfo', API_UNAVAILABLE],
    ['readTextDocument', API_UNAVAILABLE]
  ]
}
