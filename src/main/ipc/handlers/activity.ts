import { listActivityTimeline } from '../../services/activity'
import { recordActivityEvent } from '../../services/activityEvents'
import { IPC_CHANNELS } from '../../../shared/ipc'

export function registerActivityHandlers(handle) {
  handle(IPC_CHANNELS.activityTimeline, async (_event, options) => {
    return await listActivityTimeline(options)
  })
  handle(IPC_CHANNELS.activityRecord, async (_event, event) => {
    return await recordActivityEvent(event)
  })
}
