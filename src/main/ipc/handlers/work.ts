import { IPC_CHANNELS } from '../../../shared/ipc'
import { listWork } from '../../services/workIndex'

export function registerWorkHandlers(handle) {
  handle(IPC_CHANNELS.workList, async (_event, options) => await listWork(options))
}
