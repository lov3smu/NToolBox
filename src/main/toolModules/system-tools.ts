import type { MainToolModule } from './types'
import { registerSystemToolsHandlers } from '../ipc/handlers/systemTools'

export const systemToolsToolModule: MainToolModule = {
  id: 'system-tools',
  registerIpc(handle) {
    registerSystemToolsHandlers(handle)
  }
}
