import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    sqlTemplatesList: 'sql-templates-list',
    sqlTemplateSave: 'sql-template-save',
    sqlTemplateRemove: 'sql-template-remove',
    sqlTemplateSetStatus: 'sql-template-set-status',
    sqlTemplateGenerate: 'sql-template-generate',
    sqlTemplateLearn: 'sql-template-learn',
    sqlTemplateInfer: 'sql-template-infer',
    sqlTemplateExport: 'sql-template-export',
    sqlTemplateImport: 'sql-template-import',
    emailTemplatesList: 'email-templates-list',
    emailTemplateSave: 'email-template-save',
    emailTemplateRemove: 'email-template-remove',
    emailTemplateSend: 'email-template-send',
    emailTemplateDraftSupport: 'email-template-draft-support',
    emailTemplateSendSupport: 'email-template-send-support',
    emailTemplateSaveDraft: 'email-template-save-draft'
  },
  methods: [
    ['sqlTemplatesList', []],
    ['sqlTemplateSave', { success: false }],
    ['sqlTemplateRemove', { success: false }],
    ['sqlTemplateSetStatus', { success: false }],
    ['sqlTemplateGenerate', { success: false, sql: '', missing: [] }],
    ['sqlTemplateLearn', { success: false }],
    ['sqlTemplateInfer', { success: false, values: {} }],
    ['sqlTemplateExport', { success: false, canceled: true }],
    ['sqlTemplateImport', { success: false, canceled: true }],
    ['emailTemplatesList', []],
    ['emailTemplateSave', { success: false }],
    ['emailTemplateRemove', { success: false }],
    ['emailTemplateSend', { success: false }],
    ['emailTemplateDraftSupport', { available: false, tool: '' }],
    ['emailTemplateSendSupport', { available: false, tool: '' }],
    ['emailTemplateSaveDraft', { success: false }]
  ]
}
