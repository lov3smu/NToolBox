import type { MainToolModule } from './types'
import { registerRedisHandlers } from '../ipc/handlers/redis'

export const redisToolModule: MainToolModule = {
  id: 'redis',
  registerIpc(handle) {
    registerRedisHandlers(handle)
  }
}
