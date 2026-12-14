import { IPC_CHANNELS } from '../../../shared/ipc'
import {
  checkoutGitBranchForWorkbench,
  commitGit,
  createGitBranchForWorkbench,
  generateGitCommitMessage,
  getGitDiff,
  getGitLog,
  getGitStatus,
  listGitBranchesForWorkbench,
  showGitCommit,
  stageGitFiles,
  unstageGitFiles
} from '../../services/git'

export function registerGitHandlers(handle) {
  handle(IPC_CHANNELS.gitStatus, async (_event, payload) => getGitStatus(payload?.path ?? payload))

  handle(IPC_CHANNELS.gitDiff, async (_event, payload) => getGitDiff(payload || {}))

  handle(IPC_CHANNELS.gitStage, async (_event, payload) => stageGitFiles(payload || {}))

  handle(IPC_CHANNELS.gitUnstage, async (_event, payload) => unstageGitFiles(payload || {}))

  handle(IPC_CHANNELS.gitCommit, async (_event, payload) => commitGit(payload || {}))

  handle(IPC_CHANNELS.gitBranches, async (_event, path) => listGitBranchesForWorkbench(path))

  handle(IPC_CHANNELS.gitCreateBranch, async (_event, payload) =>
    createGitBranchForWorkbench(payload?.path, payload?.branch)
  )

  handle(IPC_CHANNELS.gitCheckoutBranch, async (_event, payload) =>
    checkoutGitBranchForWorkbench(payload?.path, payload?.branch)
  )

  handle(IPC_CHANNELS.gitLog, async (_event, payload) => getGitLog(payload || {}))

  handle(IPC_CHANNELS.gitCommitShow, async (_event, payload) => showGitCommit(payload || {}))

  handle(IPC_CHANNELS.gitGenerateMessage, async (_event, payload) => generateGitCommitMessage(payload || {}))
}
