import type { MainToolModule } from './types'
import { registerTerminalHandlers } from '../ipc/handlers/terminal'

export const terminalToolModule: MainToolModule = {
  id: 'terminal',
  registerIpc(handle) {
    registerTerminalHandlers(handle)
  }
}
