import type { MainToolModule } from './types'
import { registerRecipeHandlers } from '../ipc/handlers/recipes'

export const recipesToolModule: MainToolModule = {
  id: 'recipes',
  registerIpc(handle) {
    registerRecipeHandlers(handle)
  }
}
