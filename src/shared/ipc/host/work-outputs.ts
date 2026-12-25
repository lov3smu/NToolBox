import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    workOutputsList: 'work-outputs-list',
    workOutputsSearch: 'work-outputs-search',
    workOutputsGet: 'work-outputs-get'
  },
  methods: [
    ['workOutputsList', { success: false, items: [], total: 0, hasMore: false, error: 'API not available' }],
    ['workOutputsSearch', { success: false, items: [], total: 0, error: 'API not available' }],
    ['workOutputsGet', { success: false, output: null, error: 'API not available' }]
  ]
}
