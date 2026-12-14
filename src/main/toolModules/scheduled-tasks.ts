import type { MainToolModule } from './types'
import { registerScheduledTaskHandlers } from '../ipc/handlers/scheduledTasks'

export const scheduledTasksToolModule: MainToolModule = {
  id: 'scheduled-tasks',
  registerIpc(handle) {
    registerScheduledTaskHandlers(handle)
  }
}
