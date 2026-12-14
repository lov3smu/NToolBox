import type { MainToolModule } from './types'
import { registerChatHandlers } from '../ipc/handlers/chat'

export const chatToolModule: MainToolModule = {
  id: 'chat',
  registerIpc(handle) {
    registerChatHandlers(handle)
  }
}
