import { ipcMain } from 'electron'
import { registerAppHandlers } from './handlers/app'
import { registerWindowHandlers } from './handlers/window'
import { registerFileHandlers } from './handlers/files'
import { registerAiHandlers } from './handlers/ai'
import { registerDraftHandlers } from './handlers/drafts'
import { registerSnippetHandlers } from './handlers/snippets'
import { registerAppearanceHandlers } from './handlers/appearance'
import { registerExtensionHandlers } from './handlers/extensions'
import { registerNotificationHandlers } from './handlers/notifications'
import { registerSystemHandlers } from './handlers/system'
import { registerTeamShareHandlers } from './handlers/teamShare'
import { registerWorkOutputHandlers } from './handlers/workOutputs'
import { registerWorkHandlers } from './handlers/work'
import { createIpcHandle, setupModuleRuntime } from './moduleRuntime'

const registerHandlers = [
  registerAppHandlers,
  registerWindowHandlers,
  registerFileHandlers,
  registerAiHandlers,
  registerDraftHandlers,
  registerSnippetHandlers,
  registerAppearanceHandlers,
  registerExtensionHandlers,
  registerNotificationHandlers,
  registerSystemHandlers,
  registerTeamShareHandlers,
  registerWorkOutputHandlers,
  registerWorkHandlers
]

export function registerIPCHandlers(ipc = ipcMain, options: any = {}) {
  const handle = createIpcHandle(ipc)
  for (const register of registerHandlers) {
    register(handle)
  }
  setupModuleRuntime(ipc, options.disabledModules || [])
}

export function setupIPCHandlers(options: any = {}) {
  registerIPCHandlers(ipcMain, options)
}
