import type { MainToolModule } from './types'
import { registerFileManagerHandlers } from '../ipc/handlers/files'

export const fileManagerToolModule: MainToolModule = {
  id: 'file-manager',
  registerIpc(handle) {
    registerFileManagerHandlers(handle)
  }
}
