import type { MainToolModule } from './types'
import { registerWorkflowHandlers } from '../ipc/handlers/workflow'

export const workflowsToolModule: MainToolModule = {
  id: 'workflows',
  registerIpc(handle) {
    registerWorkflowHandlers(handle)
  }
}
