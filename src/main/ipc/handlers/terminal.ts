import { IPC_CHANNELS } from '../../../shared/ipc'
import {
  closeAllTerminals,
  createTerminal,
  killTerminal,
  listTerminalShells,
  resizeTerminal,
  writeTerminal
} from '../../services/terminal/index'

export function registerTerminalHandlers(handle) {
  handle(IPC_CHANNELS.terminalListShells, async () => listTerminalShells())

  handle(IPC_CHANNELS.terminalCreate, async (event, options) => createTerminal(event.sender, options || {}))

  handle(IPC_CHANNELS.terminalWrite, async (event, id, data) => writeTerminal(event.sender, id, data))

  handle(IPC_CHANNELS.terminalResize, async (event, id, cols, rows) => resizeTerminal(event.sender, id, cols, rows))

  handle(IPC_CHANNELS.terminalKill, async (event, id) => killTerminal(event.sender, id))

  handle(IPC_CHANNELS.terminalCloseAll, async (event) => closeAllTerminals(event.sender))
}
