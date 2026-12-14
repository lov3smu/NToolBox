import type { MainToolModule } from './types'
import { registerClipboardHandlers } from '../ipc/handlers/clipboard'

export const clipboardToolModule: MainToolModule = {
  id: 'clipboard',
  registerIpc(handle) {
    registerClipboardHandlers(handle)
  }
}
