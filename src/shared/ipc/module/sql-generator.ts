import { API_UNAVAILABLE } from '../core.js'
import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    generateScript: 'generate-script'
  },
  methods: [['generateScript', API_UNAVAILABLE]]
}
