import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    userSnippetsLoad: 'user-snippets-load',
    userSnippetsSave: 'user-snippets-save'
  },
  methods: [
    ['userSnippetsLoad', { items: [] }],
    ['userSnippetsSave', { success: false }]
  ]
}
