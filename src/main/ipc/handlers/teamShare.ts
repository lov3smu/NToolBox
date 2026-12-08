import { IPC_CHANNELS } from '../../../shared/ipc'
import { applyTeamShare, exportTeamShare, previewTeamShare } from '../../services/teamShare'

export function registerTeamShareHandlers(handle) {
  handle(IPC_CHANNELS.teamShareExport, async () => exportTeamShare())

  handle(IPC_CHANNELS.teamSharePreview, async () => previewTeamShare())

  handle(IPC_CHANNELS.teamShareApply, async (_event, payload: any = {}) => applyTeamShare(payload?.token))
}
