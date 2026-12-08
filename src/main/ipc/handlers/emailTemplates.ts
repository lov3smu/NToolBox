import { IPC_CHANNELS } from '../../../shared/ipc'
import {
  getEmailDraftSupport,
  getEmailSendSupport,
  listEmailTemplates,
  removeEmailTemplate,
  saveEmailTemplate,
  saveEmailTemplateDraft,
  sendEmailTemplate
} from '../../services/templates/emailTemplates'

export function registerEmailTemplateHandlers(handle) {
  handle(IPC_CHANNELS.emailTemplatesList, async (_event, options: any = {}) => {
    return listEmailTemplates(options && typeof options === 'object' ? options : {})
  })

  handle(IPC_CHANNELS.emailTemplateSave, async (_event, template: any = {}) => {
    return saveEmailTemplate(template && typeof template === 'object' ? template : {})
  })

  handle(IPC_CHANNELS.emailTemplateRemove, async (_event, id) => {
    return removeEmailTemplate(id)
  })

  handle(IPC_CHANNELS.emailTemplateSend, async (_event, payload: any = {}) => {
    return sendEmailTemplate(payload && typeof payload === 'object' ? payload : {})
  })

  handle(IPC_CHANNELS.emailTemplateDraftSupport, async () => {
    return getEmailDraftSupport()
  })

  handle(IPC_CHANNELS.emailTemplateSendSupport, async () => {
    return getEmailSendSupport()
  })

  handle(IPC_CHANNELS.emailTemplateSaveDraft, async (_event, payload: any = {}) => {
    return saveEmailTemplateDraft(payload && typeof payload === 'object' ? payload : {})
  })
}
