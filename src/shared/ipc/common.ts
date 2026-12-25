import type { IpcDomainContract } from './core.js'

export const domain: IpcDomainContract = {
  events: {
    navigateTo: 'navigate-to'
  },
  listeners: [['onNavigateTo', 'navigateTo']]
}
