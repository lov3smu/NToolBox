import type { MainToolModule } from './types'
import { registerSqlGeneratorHandlers } from '../ipc/handlers/sqlGenerator'

export const sqlGeneratorToolModule: MainToolModule = {
  id: 'sql-generator',
  registerIpc(handle) {
    registerSqlGeneratorHandlers(handle)
  }
}
