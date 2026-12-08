import { IPC_CHANNELS } from '../../../shared/ipc'
import {
  deleteScheduledTask,
  listScheduledTasks,
  runScheduledTaskNow,
  saveScheduledTask
} from '../../services/automation/scheduledTasks'
import { runRecipeWithAi } from '../../services/ai/recipeRunner'

export function registerScheduledTaskHandlers(handle) {
  handle(IPC_CHANNELS.scheduledTasksList, async () => listScheduledTasks())

  handle(IPC_CHANNELS.scheduledTasksSave, async (_event, task) => saveScheduledTask(task))

  handle(IPC_CHANNELS.scheduledTasksDelete, async (_event, id) => {
    if (typeof id !== 'string') return { success: false, error: 'missing id' }
    return deleteScheduledTask(id)
  })

  handle(IPC_CHANNELS.scheduledTasksRun, async (_event, id) => {
    if (typeof id !== 'string') return { success: false, error: 'missing id' }
    return runScheduledTaskNow(id)
  })

  handle(IPC_CHANNELS.recipeRun, async (_event, payload) => {
    return await runRecipeWithAi(payload?.steps, payload?.input)
  })
}
