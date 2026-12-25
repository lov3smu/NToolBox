import type { MainToolModule } from './types'
import { registerDatabaseHandlers } from '../ipc/handlers/database'

export const databaseToolModule: MainToolModule = {
  id: 'database',
  registerIpc(handle) {
    registerDatabaseHandlers(handle)
  }
}
