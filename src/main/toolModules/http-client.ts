import type { MainToolModule } from './types'
import { registerHttpClientHandlers } from '../ipc/handlers/httpClient'

export const httpClientToolModule: MainToolModule = {
  id: 'http-client',
  registerIpc(handle) {
    registerHttpClientHandlers(handle)
  }
}
