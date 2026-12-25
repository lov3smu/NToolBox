import { IPC_CHANNELS } from '../../../shared/ipc'
import { runRecipeWithAi } from '../../services/ai/recipeRunner'

export function registerRecipeHandlers(handle) {
  handle(IPC_CHANNELS.recipeRun, async (_event, payload) => {
    return await runRecipeWithAi(payload?.steps, payload?.input)
  })
}
