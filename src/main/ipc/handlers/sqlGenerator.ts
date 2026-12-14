import { IPC_CHANNELS } from '../../../shared/ipc'
import { generateSQLFile } from '../../services/templates/sqlScriptFile'

export function registerSqlGeneratorHandlers(handle) {
  handle(IPC_CHANNELS.generateScript, async (_event, scriptInfo) => await generateSQLFile(scriptInfo))
}
