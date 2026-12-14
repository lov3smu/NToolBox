import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    appearanceBackgroundSelect: 'appearance-background-select',
    appearanceBackgroundGet: 'appearance-background-get',
    appearanceBackgroundClear: 'appearance-background-clear'
  },
  methods: [
    ['appearanceBackgroundSelect', { canceled: true }],
    ['appearanceBackgroundGet', { success: false }],
    ['appearanceBackgroundClear', { success: false }]
  ]
}
