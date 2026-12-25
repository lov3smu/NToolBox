import { IPC_CHANNELS } from '../../../shared/ipc'
import {
  cancelWorkflowRun,
  clearWorkflowRuns,
  deleteWorkflow,
  getWorkflowRun,
  getWorkflowState,
  listWorkflowRuns,
  runWorkflow,
  saveWorkflow
} from '../../services/workflow'

export function registerWorkflowHandlers(handle) {
  handle(IPC_CHANNELS.workflowList, async () => getWorkflowState())

  handle(IPC_CHANNELS.workflowSave, async (_event, workflow) => saveWorkflow(workflow))

  handle(IPC_CHANNELS.workflowDelete, async (_event, id) => {
    if (typeof id !== 'string' || !id) return { success: false, error: 'missing id' }
    return deleteWorkflow(id)
  })

  handle(IPC_CHANNELS.workflowRun, async (_event, payload) => runWorkflow(payload || {}))

  handle(IPC_CHANNELS.workflowRunCancel, async (_event, runId) => cancelWorkflowRun(runId))

  handle(IPC_CHANNELS.workflowRunList, async (_event, options) => ({
    success: true,
    runs: await listWorkflowRuns(options || {})
  }))

  handle(IPC_CHANNELS.workflowRunGet, async (_event, id) => getWorkflowRun(id))

  handle(IPC_CHANNELS.workflowRunClear, async (_event, options) => clearWorkflowRuns(options || {}))
}
