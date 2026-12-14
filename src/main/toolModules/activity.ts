import type { MainToolModule } from './types'
import { registerActivityHandlers } from '../ipc/handlers/activity'

export const activityToolModule: MainToolModule = {
  id: 'activity',
  registerIpc(handle) {
    registerActivityHandlers(handle)
  }
}
