import { matchKeyword } from './keywordMatch.js'
import { extractTemplateVariables, fillTemplate } from './templates.js'

export const EMAIL_TEMPLATE_FORMATS = Object.freeze(['text', 'html'])

export const EMAIL_TEMPLATE_FORMAT_NAMES = Object.freeze({
  text: '纯文本',
  html: 'HTML'
})

export const EMAIL_TEMPLATE_LIMITS = Object.freeze({
  name: 60,
  subject: 200,
  body: 20000,
  recipient: 320,
  recipients: 50
})

const ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/
const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/
const RECIPIENT_SPLIT_PATTERN = /[,，;；\n\r]+/
const DISPLAY_NAME_PATTERN = /^(.*)<([^<>]+)>$/

function trimText(value, limit) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : ''
}

export function parseEmailRecipients(input) {
  const list = Array.isArray(input) ? input : typeof input === 'string' ? input.split(RECIPIENT_SPLIT_PATTERN) : []
  const recipients: any[] = []
  const invalid: any[] = []
  for (const raw of list) {
    const text = trimText(
      typeof raw === 'string' ? raw : raw === null || raw === undefined ? '' : String(raw),
      EMAIL_TEMPLATE_LIMITS.recipient
    )
    if (!text) continue
    const display = DISPLAY_NAME_PATTERN.exec(text)
    const address = (display ? display[2] : text).trim()
    if (!EMAIL_PATTERN.test(address)) {
      invalid.push(text)
      continue
    }
    const name = display ? display[1].trim().replace(/^["']|["']$/g, '') : ''
    const normalized = name ? `${name} <${address}>` : address
    if (!recipients.some((item) => item.toLowerCase() === normalized.toLowerCase())) recipients.push(normalized)
  }
  return {
    recipients: recipients.slice(0, EMAIL_TEMPLATE_LIMITS.recipients),
    invalid,
    overflow: recipients.length > EMAIL_TEMPLATE_LIMITS.recipients
  }
}

export function formatEmailRecipients(recipients) {
  return Array.isArray(recipients)
    ? recipients.filter((item) => typeof item === 'string' && item.trim()).join(', ')
    : ''
}

export function normalizeEmailTemplate(input = undefined) {
  const source = input && typeof input === 'object' ? input : {}
  const subject = trimText(source.subject, EMAIL_TEMPLATE_LIMITS.subject)
  return {
    id: typeof source.id === 'string' && ID_PATTERN.test(source.id) ? source.id : '',
    name: trimText(source.name, EMAIL_TEMPLATE_LIMITS.name) || subject.slice(0, EMAIL_TEMPLATE_LIMITS.name),
    subject,
    format: EMAIL_TEMPLATE_FORMATS.includes(source.format) ? source.format : 'text',
    body: typeof source.body === 'string' ? source.body.trim().slice(0, EMAIL_TEMPLATE_LIMITS.body) : '',
    to: parseEmailRecipients(source.to).recipients,
    cc: parseEmailRecipients(source.cc).recipients
  }
}

export function validateEmailTemplate(template) {
  const errors: any[] = []
  if (!template || typeof template !== 'object') return { ok: false, errors: ['模板数据无效'] }
  if (!template.name) errors.push('请填写模板名称')
  if (!template.subject) errors.push('请填写邮件标题')
  else if (/[\r\n]/.test(template.subject)) errors.push('邮件标题不能包含换行')
  if (!template.body) errors.push('请填写邮件正文')
  if (!Array.isArray(template.to) || !template.to.length) errors.push('请至少填写一个收件人')
  if (!EMAIL_TEMPLATE_FORMATS.includes(template.format)) errors.push('正文格式取值无效')
  return { ok: errors.length === 0, errors }
}

export function emailTemplateVariables(template) {
  const names: any[] = []
  for (const part of [template?.subject, template?.body]) {
    for (const name of extractTemplateVariables(part)) {
      if (!names.includes(name)) names.push(name)
    }
  }
  return names
}

export function fillEmailTemplate(template, values: any = {}) {
  const subject = fillTemplate(typeof template?.subject === 'string' ? template.subject : '', values)
  const body = fillTemplate(typeof template?.body === 'string' ? template.body : '', values)
  const missing = emailTemplateVariables(template).filter((name) => {
    const value = values ? values[name] : undefined
    return typeof value !== 'string' || !value.trim()
  })
  return { subject, body, missing }
}

export function matchEmailTemplateKeyword(template, keyword) {
  const item = template && typeof template === 'object' ? template : {}
  return matchKeyword(
    [
      item.name,
      item.subject,
      item.body,
      ...(Array.isArray(item.to) ? item.to : []),
      ...(Array.isArray(item.cc) ? item.cc : [])
    ],
    keyword
  )
}

function escapeHtmlText(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const MAIL_CELL_STYLE = 'border:1px solid #d1d5db;padding:6px 8px;vertical-align:top'
const MAIL_HEAD_STYLE = `${MAIL_CELL_STYLE};background:#f3f4f6;text-align:left;font-weight:600`

// 生成内联样式的表格片段，保证 Gmail / Outlook 等客户端渲染一致；表头留空由用户填写
export function buildMailTableHtml({ columns = 3, rows = 3, headers = [] }: any = {}) {
  const toCount = (value, fallback) => {
    const num = Math.floor(Number(value))
    return Number.isFinite(num) ? num : fallback
  }
  const cols = Math.min(Math.max(1, toCount(columns, 3)), 8)
  const rowCount = Math.min(Math.max(1, toCount(rows, 3)), 30)
  const headCells: any[] = []
  for (let index = 0; index < cols; index += 1) {
    const label = Array.isArray(headers) && typeof headers[index] === 'string' ? headers[index].trim() : ''
    headCells.push(`<th style="${MAIL_HEAD_STYLE}">${label ? escapeHtmlText(label) : '&nbsp;'}</th>`)
  }
  const bodyRows: any[] = []
  for (let row = 0; row < rowCount; row += 1) {
    const cells: any[] = []
    for (let col = 0; col < cols; col += 1) cells.push(`<td style="${MAIL_CELL_STYLE}">&nbsp;</td>`)
    bodyRows.push(`<tr>${cells.join('')}</tr>`)
  }
  return [
    '<table style="border-collapse:collapse;width:100%;margin:8px 0" border="1" cellpadding="6" cellspacing="0">',
    `<thead><tr>${headCells.join('')}</tr></thead>`,
    `<tbody>${bodyRows.join('')}</tbody>`,
    '</table><p><br></p>'
  ].join('')
}

const EXACT_SEND_TOOL_NAMES = new Set([
  'send_email',
  'send_mail',
  'sendmail',
  'send-email',
  'send_email_message',
  'send_mail_message'
])

// 从已连接的 MCP 工具里挑选邮件发送工具：名称优先，其次结合服务器名判断
export function pickMailSendTool(tools) {
  const list = Array.isArray(tools) ? tools : []
  let best = null
  let bestScore = 0
  for (const tool of list) {
    if (!tool || typeof tool.fullName !== 'string' || typeof tool.toolName !== 'string') continue
    const name = tool.toolName.toLowerCase()
    const server = typeof tool.serverName === 'string' ? tool.serverName.toLowerCase() : ''
    const params = tool.parameters && typeof tool.parameters === 'object' ? tool.parameters : {}
    const hasMailFields = Boolean(params.properties && (params.properties.to || params.properties.subject))
    const mailHint = /mail|email|smtp|imap|pop\d?/.test(`${name} ${server}`)
    let score = 0
    if (EXACT_SEND_TOOL_NAMES.has(name)) score = 100
    else if (name.includes('send') && mailHint) score = 60
    else if (name.includes('send') && hasMailFields) score = 40
    if (score > bestScore) {
      best = tool
      bestScore = score
    }
  }
  return best
}

const EXACT_DRAFT_TOOL_NAMES = new Set([
  'savedraft',
  'savedrafts',
  'createdraft',
  'createdrafts',
  'draftemail',
  'draftmail',
  'adddraft',
  'composedraft',
  'newdraft',
  'writedraft',
  'saveemaildraft',
  'savemaildraft',
  'savetodrafts'
])

const DRAFT_ACTION_PATTERN = /^(save|create|add|new|compose|write|put|store)/
const DRAFT_READ_PATTERN = /^(send|move|delete|list|get|search|read|find|open|fetch)/

// 从已连接的 MCP 工具里挑选草稿工具：只认 save/create/add 等写入语义，避免误选发送/移动/查询草稿的工具
export function pickMailDraftTool(tools) {
  const list = Array.isArray(tools) ? tools : []
  let best = null
  let bestScore = 0
  for (const tool of list) {
    if (!tool || typeof tool.fullName !== 'string' || typeof tool.toolName !== 'string') continue
    const name = aliasKey(tool.toolName)
    const server = typeof tool.serverName === 'string' ? tool.serverName.toLowerCase() : ''
    const params = tool.parameters && typeof tool.parameters === 'object' ? tool.parameters : {}
    const hasMailFields = Boolean(params.properties && (params.properties.to || params.properties.subject))
    const mailHint = /mail|email|smtp|imap|pop\d?/.test(`${name} ${server}`)
    let score = 0
    if (EXACT_DRAFT_TOOL_NAMES.has(name)) score = 100
    else if (DRAFT_READ_PATTERN.test(name)) score = 0
    else if (name.includes('draft')) {
      if (DRAFT_ACTION_PATTERN.test(name)) score = 80
      else if (mailHint) score = 60
      else if (hasMailFields) score = 40
    }
    if (score > bestScore) {
      best = tool
      bestScore = score
    }
  }
  return best
}

const FIELD_ALIASES = Object.freeze({
  to: ['to', 'recipient', 'recipients', 'receiver', 'receivers', 'mailto', 'mailtoaddresses'],
  cc: ['cc', 'carboncopy', 'ccaddresses', 'ccrecipients'],
  subject: ['subject', 'mailtitle', 'mailsubject'],
  text: ['text', 'plain', 'plaintext', 'plainbody', 'bodyplain', 'content', 'message', 'body', 'textbody', 'bodytext'],
  html: ['html', 'htmlbody', 'bodyhtml']
})

const ALIAS_LOOKUP = new Map()
for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
  for (const alias of aliases) ALIAS_LOOKUP.set(alias, field)
}

function aliasKey(name) {
  return name.toLowerCase().replace(/[_\-\s]/g, '')
}

function recipientText(value) {
  if (Array.isArray(value)) return formatEmailRecipients(value)
  return typeof value === 'string' ? value.trim() : ''
}

// 按工具 schema 的参数名把标题/正文/收件人映射到实际入参
export function buildMailToolArgs(tool, payload: any = {}) {
  const schema = tool?.parameters && typeof tool.parameters === 'object' ? tool.parameters : {}
  const properties = schema.properties && typeof schema.properties === 'object' ? schema.properties : {}
  const propNames = Object.keys(properties)
  const result = { ok: false, values: {}, missingRequired: [], unsupported: [] }
  if (!propNames.length) return result
  const required = Array.isArray(schema.required) ? schema.required.filter((key) => typeof key === 'string') : []
  const propsFor = (field) => propNames.filter((key) => ALIAS_LOOKUP.get(aliasKey(key)) === field)
  const values: any = {}
  const assign = (field, value) => {
    if (!value) return false
    const candidates = propsFor(field)
    if (!candidates.length) return false
    for (const key of candidates) {
      if (!(key in values)) values[key] = value
    }
    return true
  }
  const to = recipientText(payload.to)
  const cc = recipientText(payload.cc)
  const subject = typeof payload.subject === 'string' ? payload.subject.trim() : ''
  const body = typeof payload.body === 'string' ? payload.body : ''
  if (to && !assign('to', to)) result.unsupported.push('to')
  if (cc && !assign('cc', cc)) result.unsupported.push('cc')
  if (subject && !assign('subject', subject)) result.unsupported.push('subject')
  if (body) {
    const field = payload.format === 'html' ? 'html' : 'text'
    if (!assign(field, body)) result.unsupported.push(field)
  }
  result.values = values
  result.missingRequired = required.filter((key) => !(key in values))
  result.ok = !result.unsupported.length && !result.missingRequired.length
  return result
}
