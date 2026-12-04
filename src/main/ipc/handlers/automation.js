import { IPC_CHANNELS } from '../../../shared/ipc.js'
import {
  clearAutomationRunHistory,
  deleteAutomationRule,
  getAutomationState,
  saveAutomationRule
} from '../../services/automation/index.js'

export function registerAutomationHandlers(handle) {
  handle(IPC_CHANNELS.automationList, async () => getAutomationState())

  handle(IPC_CHANNELS.automationSaveRule, async (_event, rule) => saveAutomationRule(rule))

  handle(IPC_CHANNELS.automationDeleteRule, async (_event, id) => {
    if (typeof id !== 'string' || !id) return { success: false, error: 'missing id' }
    return deleteAutomationRule(id)
  })

  handle(IPC_CHANNELS.automationClearRuns, async () => clearAutomationRunHistory())
}
