import type { MainToolModule } from './types'
import { registerMarkdownHandlers } from '../ipc/handlers/markdown'

export const markdownEditorToolModule: MainToolModule = {
  id: 'markdown-editor',
  registerIpc(handle) {
    registerMarkdownHandlers(handle)
  }
}
