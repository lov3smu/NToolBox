import { IPC_CHANNELS } from '../../../shared/ipc'
import { t } from '../../services/i18n'
import { getWorkOutput, listWorkOutputs, searchWorkOutputs } from '../../services/workOutputs'

export function registerWorkOutputHandlers(handle) {
  handle(IPC_CHANNELS.workOutputsList, async (_event, options) => {
    const result = await listWorkOutputs(options && typeof options === 'object' ? options : {})
    return { success: true, ...result }
  })

  handle(IPC_CHANNELS.workOutputsSearch, async (_event, options) => {
    const result = await searchWorkOutputs(options && typeof options === 'object' ? options : {})
    return { success: true, ...result }
  })

  handle(IPC_CHANNELS.workOutputsGet, async (_event, id) => {
    const output = await getWorkOutput(id)
    if (!output) return { success: false, output: null, error: t('未找到运行产物') }
    return { success: true, output }
  })
}
