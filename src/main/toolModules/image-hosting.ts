import type { MainToolModule } from './types'
import { registerImageHostHandlers } from '../ipc/handlers/imageHost'

export const imageHostingToolModule: MainToolModule = {
  id: 'image-hosting',
  registerIpc(handle) {
    registerImageHostHandlers(handle)
  }
}
