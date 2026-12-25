import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    recipeRun: 'recipe-run'
  },
  methods: [['recipeRun', { success: false, error: 'API not available' }]]
}
