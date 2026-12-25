import type { MainToolModule } from './types'
import { registerSqlTemplateHandlers } from '../ipc/handlers/sqlTemplates'
import { registerEmailTemplateHandlers } from '../ipc/handlers/emailTemplates'

export const templateCenterToolModule: MainToolModule = {
  id: 'template-center',
  registerIpc(handle) {
    registerSqlTemplateHandlers(handle)
    registerEmailTemplateHandlers(handle)
  }
}
