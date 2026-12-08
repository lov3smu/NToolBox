import { ipcMain } from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { log } from '../utils'
import { registerAppHandlers } from './handlers/app'
import { registerWindowHandlers } from './handlers/window'
import { registerFileHandlers } from './handlers/files'
import { registerClipboardHandlers } from './handlers/clipboard'
import { registerChatHandlers } from './handlers/chat'
import { registerAiHandlers } from './handlers/ai'
import { registerDatabaseHandlers } from './handlers/database'
import { registerDraftHandlers } from './handlers/drafts'
import { registerSnippetHandlers } from './handlers/snippets'
import { registerMarkdownHandlers } from './handlers/markdown'
import { registerImageViewerHandlers } from './handlers/imageViewer'
import { registerAppearanceHandlers } from './handlers/appearance'
import { registerImageHostHandlers } from './handlers/imageHost'
import { registerPasswordVaultHandlers } from './handlers/passwordVault'
import { registerProfileHandlers } from './handlers/profiles'
import { registerExtensionHandlers } from './handlers/extensions'
import { registerHttpClientHandlers } from './handlers/httpClient'
import { registerNotificationHandlers } from './handlers/notifications'
import { registerActivityHandlers } from './handlers/activity'
import { registerSystemHandlers } from './handlers/system'
import { registerScheduledTaskHandlers } from './handlers/scheduledTasks'
import { registerSqlTemplateHandlers } from './handlers/sqlTemplates'
import { registerEmailTemplateHandlers } from './handlers/emailTemplates'
import { registerAutomationHandlers } from './handlers/automation'
import { registerTeamShareHandlers } from './handlers/teamShare'

const registerHandlers = [
  registerAppHandlers,
  registerWindowHandlers,
  registerFileHandlers,
  registerClipboardHandlers,
  registerChatHandlers,
  registerAiHandlers,
  registerDatabaseHandlers,
  registerDraftHandlers,
  registerSnippetHandlers,
  registerMarkdownHandlers,
  registerImageViewerHandlers,
  registerAppearanceHandlers,
  registerImageHostHandlers,
  registerPasswordVaultHandlers,
  registerProfileHandlers,
  registerExtensionHandlers,
  registerHttpClientHandlers,
  registerNotificationHandlers,
  registerActivityHandlers,
  registerSystemHandlers,
  registerScheduledTaskHandlers,
  registerSqlTemplateHandlers,
  registerEmailTemplateHandlers,
  registerAutomationHandlers,
  registerTeamShareHandlers
]

const TRUSTED_RENDERER_FILE = path.join('renderer', 'index.html')

// 只接受应用自身渲染页面发起的 IPC；子帧、about:srcdoc、外部页面一律拒绝
export function isTrustedSenderFrame(frame) {
  const rawUrl = frame?.url
  if (typeof rawUrl !== 'string' || !rawUrl) return false

  let parsed
  try {
    parsed = new URL(rawUrl)
  } catch {
    return false
  }

  if (parsed.protocol === 'file:') {
    try {
      const filePath = fileURLToPath(parsed)
      return filePath.split(path.sep).slice(-2).join(path.sep) === TRUSTED_RENDERER_FILE
    } catch {
      return false
    }
  }

  const devServerUrl = process.env.ELECTRON_RENDERER_URL
  if (!devServerUrl) return false
  try {
    return parsed.origin === new URL(devServerUrl).origin
  } catch {
    return false
  }
}

export function registerIPCHandlers(ipc = ipcMain) {
  const handle = (channel, handler) => {
    ipc.handle(channel, async (event, ...args) => {
      if (!isTrustedSenderFrame(event?.senderFrame)) {
        log.warn(`已拒绝不受信任来源的 IPC 调用 [${channel}]`)
        return { __ipc: true, ok: false, error: 'IPC sender is not trusted' }
      }

      try {
        const data = await handler(event, ...args)
        return { __ipc: true, ok: true, data }
      } catch (error) {
        log.error(`IPC 处理失败 [${channel}]:`, error)
        return { __ipc: true, ok: false, error: error?.message || String(error) }
      }
    })
  }

  for (const register of registerHandlers) {
    register(handle)
  }
}

export function setupIPCHandlers() {
  registerIPCHandlers(ipcMain)
}
