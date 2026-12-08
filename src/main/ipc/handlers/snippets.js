import { IPC_CHANNELS } from '../../../shared/ipc'
import { loadUserSnippets, replaceUserSnippets } from '../../services/sqlite/snippetRepository.js'

export function registerSnippetHandlers(handle) {
  handle(IPC_CHANNELS.userSnippetsLoad, async (_event, kind) => {
    return { items: await loadUserSnippets(kind) }
  })

  handle(IPC_CHANNELS.userSnippetsSave, async (_event, kind, items) => {
    return await replaceUserSnippets(kind, items)
  })
}
