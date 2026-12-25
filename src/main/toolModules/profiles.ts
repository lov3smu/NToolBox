import type { MainToolModule } from './types'
import { registerProfileHandlers } from '../ipc/handlers/profiles'

export const profilesToolModule: MainToolModule = {
  id: 'profiles',
  registerIpc(handle) {
    registerProfileHandlers(handle)
  }
}
