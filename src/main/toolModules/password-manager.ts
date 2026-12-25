import type { MainToolModule } from './types'
import { registerPasswordVaultHandlers } from '../ipc/handlers/passwordVault'

export const passwordManagerToolModule: MainToolModule = {
  id: 'password-manager',
  registerIpc(handle) {
    registerPasswordVaultHandlers(handle)
  }
}
