import type { MainToolModule } from './types'
import { registerAutomationHandlers } from '../ipc/handlers/automation'

export const automationToolModule: MainToolModule = {
  id: 'automation',
  registerIpc(handle) {
    registerAutomationHandlers(handle)
  }
}
