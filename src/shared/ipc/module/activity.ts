import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    activityTimeline: 'activity-timeline',
    activityRecord: 'activity-record'
  },
  methods: [
    ['activityTimeline', { items: [], hasMore: false }],
    ['activityRecord', null]
  ]
}
