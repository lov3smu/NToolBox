import { IPC_CHANNELS } from '../../../shared/ipc'
import {
  applyTeamShare,
  exportTeamShare,
  exportTeamShareOutput,
  exportTeamShareOutputs,
  previewTeamShare
} from '../../services/teamShare'
import { generateTeamSigningKey, getTeamSigningStatus } from '../../services/teamSigning'

export function registerTeamShareHandlers(handle) {
  handle(IPC_CHANNELS.teamShareExport, async () => exportTeamShare())

  handle(IPC_CHANNELS.teamShareExportOutputs, async () => exportTeamShareOutputs())

  handle(IPC_CHANNELS.teamShareSigningStatus, async () => getTeamSigningStatus())

  handle(IPC_CHANNELS.teamShareSigningGenerate, async () => generateTeamSigningKey())

  handle(IPC_CHANNELS.teamSharePreview, async () => previewTeamShare())

  handle(IPC_CHANNELS.teamShareApply, async (_event, payload: any = {}) => applyTeamShare(payload?.token))

  handle(IPC_CHANNELS.workOutputsExportShare, async (_event, id) => exportTeamShareOutput(id))
}
