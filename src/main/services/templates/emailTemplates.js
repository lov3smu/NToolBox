import { getStorage } from '../sqlite/index.js'
import { t } from '../i18n.js'
import { log } from '../../utils'
import {
  EMAIL_TEMPLATE_FORMATS,
  buildMailToolArgs,
  emailTemplateVariables,
  matchEmailTemplateKeyword,
  normalizeEmailTemplate,
  parseEmailRecipients,
  validateEmailTemplate
} from '../../../shared/emailTemplates.js'
import { callMcpTool, findMailDraftTool, findMailSendTool } from '../extensions/mcp.js'

let writeQueue = Promise.resolve()

function enqueue(task) {
  const run = writeQueue.catch(() => {}).then(task)
  writeQueue = run.catch(() => {})
  return run
}

function parsePayload(raw) {
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function rowToTemplate(row) {
  const payload = parsePayload(row.payload)
  return {
    ...normalizeEmailTemplate({
      ...payload,
      id: row.id,
      name: row.name,
      subject: row.subject,
      format: row.format
    }),
    createdAt: Math.max(0, Math.floor(Number(row.created_at)) || 0),
    updatedAt: Math.max(0, Math.floor(Number(row.updated_at)) || 0)
  }
}

function templatePayload(template) {
  return JSON.stringify({
    body: template.body,
    to: template.to,
    cc: template.cc
  })
}

function newTemplateId() {
  return `tpl_mail_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

function invalidRecipientError(to, cc) {
  const invalid = [...to.invalid, ...cc.invalid]
  return invalid.length ? t('存在无效的邮箱地址：{p0}', { p0: invalid.join('、') }) : ''
}

export async function listEmailTemplates(options = {}) {
  const db = await getStorage()
  const rows = await db.all('SELECT * FROM email_templates ORDER BY updated_at DESC')
  const keyword = typeof options.query === 'string' ? options.query.trim().toLowerCase() : ''
  return rows.map(rowToTemplate).filter((template) => matchEmailTemplateKeyword(template, keyword))
}

export async function getEmailTemplate(id) {
  const templateId = String(id || '').trim()
  if (!templateId) return null
  const db = await getStorage()
  const row = await db.get('SELECT * FROM email_templates WHERE id = ?', [templateId])
  return row ? rowToTemplate(row) : null
}

export async function saveEmailTemplate(input = {}) {
  const raw = input && typeof input === 'object' ? input : {}
  const recipientError = invalidRecipientError(parseEmailRecipients(raw.to), parseEmailRecipients(raw.cc))
  if (recipientError) return { success: false, error: recipientError }
  const normalized = normalizeEmailTemplate(raw)
  const validation = validateEmailTemplate(normalized)
  if (!validation.ok) return { success: false, error: validation.errors.join('；') }

  return enqueue(async () => {
    const db = await getStorage()
    const existing = normalized.id
      ? await db
          .get('SELECT * FROM email_templates WHERE id = ?', [normalized.id])
          .then((row) => (row ? rowToTemplate(row) : null))
      : null
    const now = Date.now()
    const template = {
      ...normalized,
      id: existing?.id || normalized.id || newTemplateId(),
      createdAt: existing?.createdAt || now,
      updatedAt: now
    }
    await db.run(
      `INSERT INTO email_templates (id, name, subject, format, created_at, updated_at, payload)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          subject = excluded.subject,
          format = excluded.format,
          updated_at = excluded.updated_at,
          payload = excluded.payload`,
      [
        template.id,
        template.name,
        template.subject,
        template.format,
        template.createdAt,
        template.updatedAt,
        templatePayload(template)
      ]
    )
    log.debug(`邮件模板已保存：${template.id}`)
    return { success: true, template }
  })
}

export async function removeEmailTemplate(id) {
  const templateId = String(id || '').trim()
  if (!templateId) return { success: false, error: t('缺少模板 ID') }
  return enqueue(async () => {
    const db = await getStorage()
    await db.run('DELETE FROM email_templates WHERE id = ?', [templateId])
    return { success: true }
  })
}

const UNSUPPORTED_FIELD_NAMES = { to: '收件人', cc: '抄送', subject: '标题', text: '正文', html: '正文' }

const SEND_TOOL_MISSING = '未找到可用的邮件发送 MCP 工具，请先在 设置 → 连接器 添加并启用「邮件 IMAP/SMTP」'

const SEND_ERROR_KEYS = {
  schema: '邮件发送工具 {p0} 缺少参数定义，无法自动映射字段',
  required: '邮件发送工具缺少必填参数：{p0}',
  unsupported: '邮件发送工具不支持以下字段：{p0}',
  failed: '邮件发送失败'
}

const DRAFT_TOOL_MISSING =
  '当前邮件 MCP 未提供草稿工具（如 save_draft / create_draft），请在 设置 → 连接器 更换或升级支持草稿的邮件连接器'

const DRAFT_ERROR_KEYS = {
  schema: '草稿工具 {p0} 缺少参数定义，无法自动映射字段',
  required: '草稿工具缺少必填参数：{p0}',
  unsupported: '草稿工具不支持以下字段：{p0}',
  failed: '保存邮件草稿失败'
}

function validateMailPayload(payload, { requireVariables = true } = {}) {
  const source = payload && typeof payload === 'object' ? payload : {}
  const format = EMAIL_TEMPLATE_FORMATS.includes(source.format) ? source.format : 'text'
  const subject = typeof source.subject === 'string' ? source.subject.trim() : ''
  const body = typeof source.body === 'string' ? source.body : ''
  const to = parseEmailRecipients(source.to)
  const cc = parseEmailRecipients(source.cc)

  const recipientError = invalidRecipientError(to, cc)
  if (recipientError) return { ok: false, error: recipientError }
  if (!to.recipients.length) return { ok: false, error: t('请至少填写一个收件人') }
  if (!subject) return { ok: false, error: t('请填写邮件标题') }
  if (/[\r\n]/.test(subject)) return { ok: false, error: t('邮件标题不能包含换行') }
  if (!body.trim()) return { ok: false, error: t('请填写邮件正文') }
  if (requireVariables) {
    const missing = emailTemplateVariables({ subject, body })
    if (missing.length) return { ok: false, error: t('还有未填写的变量：{p0}', { p0: missing.join('、') }) }
  }
  return { ok: true, to: to.recipients, cc: cc.recipients, subject, body, format }
}

async function callMailTool(tool, payload, errorKeys) {
  const built = buildMailToolArgs(tool, payload)
  if (!built.ok) {
    const emptyMapping = !Object.keys(built.values).length && !built.missingRequired.length && !built.unsupported.length
    if (emptyMapping) {
      return { success: false, error: t(errorKeys.schema, { p0: tool.fullName }) }
    }
    if (built.missingRequired.length) {
      return { success: false, error: t(errorKeys.required, { p0: built.missingRequired.join(', ') }) }
    }
    return {
      success: false,
      error: t(errorKeys.unsupported, {
        p0: built.unsupported.map((field) => UNSUPPORTED_FIELD_NAMES[field] || field).join('、')
      })
    }
  }

  const result = await callMcpTool(tool.fullName, built.values)
  if (!result?.success) {
    return { success: false, tool: tool.fullName, error: result?.error || t(errorKeys.failed) }
  }
  return { success: true, tool: tool.fullName }
}

export async function sendEmailTemplate(payload = {}) {
  const validated = validateMailPayload(payload)
  if (!validated.ok) return { success: false, error: validated.error }

  const tool = findMailSendTool()
  if (!tool) return { success: false, error: t(SEND_TOOL_MISSING) }

  return callMailTool(tool, validated, SEND_ERROR_KEYS)
}

export function getEmailDraftSupport() {
  const tool = findMailDraftTool()
  return { available: Boolean(tool), tool: tool?.fullName || '' }
}

export function getEmailSendSupport() {
  const tool = findMailSendTool()
  return { available: Boolean(tool), tool: tool?.fullName || '' }
}

// 草稿允许保留未填写的变量占位符，交由邮件客户端继续编辑
export async function saveEmailTemplateDraft(payload = {}) {
  const validated = validateMailPayload(payload, { requireVariables: false })
  if (!validated.ok) return { success: false, error: validated.error }

  const tool = findMailDraftTool()
  if (!tool) return { success: false, error: t(DRAFT_TOOL_MISSING) }

  return callMailTool(tool, validated, DRAFT_ERROR_KEYS)
}
