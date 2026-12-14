import type { MainToolModule } from './types'
import { registerMemoryHandlers } from '../ipc/handlers/memory'

export const memoryToolModule: MainToolModule = {
  id: 'memory',
  registerIpc(handle) {
    registerMemoryHandlers(handle)
  }
}
