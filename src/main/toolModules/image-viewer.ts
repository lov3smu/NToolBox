import type { MainToolModule } from './types'
import { registerImageViewerHandlers } from '../ipc/handlers/imageViewer'

export const imageViewerToolModule: MainToolModule = {
  id: 'image-viewer',
  registerIpc(handle) {
    registerImageViewerHandlers(handle)
  }
}
