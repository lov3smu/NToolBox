import { API_UNAVAILABLE } from '../core.js'
import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    copyToClipboard: 'copy-to-clipboard',
    copyRichText: 'copy-rich-text',
    selectSqlFile: 'select-sql-file',
    readFile: 'read-file',
    saveSqlFile: 'save-sql-file',
    writeFile: 'write-file'
  },
  methods: [
    ['copyToClipboard', false],
    ['copyRichText', false],
    ['selectSqlFile', { canceled: true }],
    ['readFile', API_UNAVAILABLE],
    ['saveSqlFile', { canceled: true }],
    ['writeFile', API_UNAVAILABLE]
  ]
}
