import type { MainToolModule } from './types'
import { registerGitHandlers } from '../ipc/handlers/git'

export const gitToolModule: MainToolModule = {
  id: 'git',
  registerIpc(handle) {
    registerGitHandlers(handle)
  }
}
