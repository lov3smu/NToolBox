import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    workList: 'work-list'
  },
  methods: [
    [
      'workList',
      {
        success: false,
        items: [],
        total: 0,
        counts: { chat: 0, scheduled: 0, automation: 0 },
        sources: [],
        generatedAt: 0,
        error: 'API not available'
      }
    ]
  ]
}
