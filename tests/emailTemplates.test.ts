import { describe, it, expect } from 'vitest'
import {
  EMAIL_TEMPLATE_LIMITS,
  buildMailTableHtml,
  buildMailToolArgs,
  emailTemplateVariables,
  fillEmailTemplate,
  formatEmailRecipients,
  matchEmailTemplateKeyword,
  normalizeEmailTemplate,
  parseEmailRecipients,
  pickMailDraftTool,
  pickMailSendTool,
  validateEmailTemplate
} from '../src/shared/emailTemplates'

const MAIL_TOOL = {
  fullName: 'mcp__mail__send_email',
  serverName: 'mail',
  toolName: 'send_email',
  parameters: {
    type: 'object',
    properties: {
      to: { type: 'string' },
      cc: { type: 'string' },
      subject: { type: 'string' },
      text: { type: 'string' },
      html: { type: 'string' }
    },
    required: ['to', 'subject']
  }
}

describe('parseEmailRecipients', () => {
  it('splits comma, semicolon, Chinese comma and newline separated addresses', () => {
    const result = parseEmailRecipients('a@example.com, b@example.com；c@example.com，d@example.com\ne@example.com')
    expect(result.recipients).toEqual([
      'a@example.com',
      'b@example.com',
      'c@example.com',
      'd@example.com',
      'e@example.com'
    ])
    expect(result.invalid).toEqual([])
  })

  it('keeps display names and trims surrounding quotes', () => {
    const result = parseEmailRecipients('"张三" <zhang@example.com>')
    expect(result.recipients).toEqual(['张三 <zhang@example.com>'])
  })

  it('reports invalid entries and drops duplicates case-insensitively', () => {
    const result = parseEmailRecipients(['A@example.com', 'a@example.com', 'not-an-email', '@nope.com'])
    expect(result.recipients).toEqual(['A@example.com'])
    expect(result.invalid).toEqual(['not-an-email', '@nope.com'])
  })

  it('accepts arrays and enforces the recipient cap', () => {
    const input = Array.from({ length: EMAIL_TEMPLATE_LIMITS.recipients + 3 }, (_, index) => `user${index}@example.com`)
    const result = parseEmailRecipients(input)
    expect(result.recipients).toHaveLength(EMAIL_TEMPLATE_LIMITS.recipients)
    expect(result.overflow).toBe(true)
  })

  it('ignores non-string input', () => {
    expect(parseEmailRecipients(null).recipients).toEqual([])
    expect(parseEmailRecipients(42).recipients).toEqual([])
  })
})

describe('formatEmailRecipients', () => {
  it('joins recipients with comma-space and skips blanks', () => {
    expect(formatEmailRecipients(['a@example.com', '', 'b@example.com'])).toBe('a@example.com, b@example.com')
    expect(formatEmailRecipients(undefined)).toBe('')
  })
})

describe('normalizeEmailTemplate', () => {
  it('fills defaults and derives the name from the subject', () => {
    const template = normalizeEmailTemplate({ subject: '  周报  ', body: '  hi  ', to: 'a@example.com', id: 'bad id!' })
    expect(template).toMatchObject({
      id: '',
      name: '周报',
      subject: '周报',
      format: 'text',
      body: 'hi',
      to: ['a@example.com'],
      cc: []
    })
  })

  it('clamps unknown format to text and keeps html format', () => {
    expect(normalizeEmailTemplate({ format: 'markdown' }).format).toBe('text')
    expect(normalizeEmailTemplate({ format: 'html' }).format).toBe('html')
  })

  it('accepts valid ids and truncates long fields', () => {
    const template = normalizeEmailTemplate({ id: 'tpl_mail_1', subject: 'x'.repeat(500), body: 'y'.repeat(30000) })
    expect(template.id).toBe('tpl_mail_1')
    expect(template.subject).toHaveLength(EMAIL_TEMPLATE_LIMITS.subject)
    expect(template.body).toHaveLength(EMAIL_TEMPLATE_LIMITS.body)
  })
})

describe('validateEmailTemplate', () => {
  const valid = normalizeEmailTemplate({
    name: '周报',
    subject: '周报 {{week}}',
    body: '内容 {{week}}',
    to: 'a@example.com'
  })

  it('accepts a complete template', () => {
    expect(validateEmailTemplate(valid)).toEqual({ ok: true, errors: [] })
  })

  it('reports every missing piece', () => {
    const result = validateEmailTemplate(normalizeEmailTemplate({}))
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('请填写模板名称')
    expect(result.errors).toContain('请填写邮件标题')
    expect(result.errors).toContain('请填写邮件正文')
    expect(result.errors).toContain('请至少填写一个收件人')
  })

  it('rejects multi-line subjects', () => {
    const result = validateEmailTemplate({ ...valid, subject: 'a\nb' })
    expect(result.errors).toContain('邮件标题不能包含换行')
  })

  it('rejects non-object input', () => {
    expect(validateEmailTemplate(null).ok).toBe(false)
  })
})

describe('emailTemplateVariables / fillEmailTemplate', () => {
  const template = { subject: '{{title}} 周报', body: '负责人：{{owner}}\n标题：{{title}}' }

  it('dedupes variables across subject and body in order', () => {
    expect(emailTemplateVariables(template)).toEqual(['title', 'owner'])
  })

  it('fills values and reports missing ones', () => {
    const result = fillEmailTemplate(template, { title: '第 12 周' })
    expect(result.subject).toBe('第 12 周 周报')
    expect(result.body).toBe('负责人：{{owner}}\n标题：第 12 周')
    expect(result.missing).toEqual(['owner'])
  })
})

describe('matchEmailTemplateKeyword', () => {
  const template = {
    name: '周报邮件',
    subject: '本周进展',
    body: '请查收',
    to: ['leader@example.com'],
    cc: ['team@example.com']
  }

  it('matches name, subject, body and recipients', () => {
    expect(matchEmailTemplateKeyword(template, '周报')).toBe(true)
    expect(matchEmailTemplateKeyword(template, '进展')).toBe(true)
    expect(matchEmailTemplateKeyword(template, 'team@example')).toBe(true)
    expect(matchEmailTemplateKeyword(template, '')).toBe(true)
    expect(matchEmailTemplateKeyword(template, '数据库')).toBe(false)
  })
})

describe('buildMailTableHtml', () => {
  it('builds a 3x3 table with inline styles and blank headers', () => {
    const html = buildMailTableHtml()
    expect(html).toContain('<table style="border-collapse:collapse;width:100%;margin:8px 0"')
    expect(html.match(/<th /g)).toHaveLength(3)
    expect(html.match(/<td /g)).toHaveLength(9)
    expect(html).toContain(
      '<th style="border:1px solid #d1d5db;padding:6px 8px;vertical-align:top;background:#f3f4f6;text-align:left;font-weight:600">&nbsp;</th>'
    )
  })

  it('renders escaped header labels', () => {
    const html = buildMailTableHtml({ columns: 2, rows: 1, headers: ['<名称>', '值 & 备注'] })
    expect(html).toContain('&lt;名称&gt;')
    expect(html).toContain('值 &amp; 备注')
    expect(html.match(/<td /g)).toHaveLength(2)
  })

  it('clamps column and row counts', () => {
    const html = buildMailTableHtml({ columns: 99, rows: 0 })
    expect(html.match(/<th /g)).toHaveLength(8)
    expect(html.match(/<td /g)).toHaveLength(8)
  })
})

describe('pickMailSendTool', () => {
  it('prefers an exact send_email tool over other send tools', () => {
    const tools = [
      {
        fullName: 'mcp__slack__send_message',
        serverName: 'slack',
        toolName: 'send_message',
        parameters: { properties: { to: {}, subject: {} } }
      },
      MAIL_TOOL
    ]
    expect(pickMailSendTool(tools)).toBe(MAIL_TOOL)
  })

  it('falls back to send tools on mail-like servers', () => {
    const tool = { fullName: 'mcp__imap__send', serverName: 'imap-server', toolName: 'send', parameters: {} }
    expect(pickMailSendTool([tool])).toBe(tool)
  })

  it('returns null when nothing fits', () => {
    expect(
      pickMailSendTool([{ fullName: 'mcp__db__query', serverName: 'db', toolName: 'query', parameters: {} }])
    ).toBeNull()
    expect(pickMailSendTool(null)).toBeNull()
  })
})

describe('pickMailDraftTool', () => {
  const draftTool = {
    fullName: 'mcp__mail__save_draft',
    serverName: 'mail',
    toolName: 'save_draft',
    parameters: { properties: { to: {}, subject: {}, text: {} } }
  }

  it('picks exact draft tool names', () => {
    expect(pickMailDraftTool([draftTool])).toBe(draftTool)
    const createDraft = { fullName: 'mcp__m__create_draft', serverName: 'm', toolName: 'create_draft', parameters: {} }
    expect(pickMailDraftTool([createDraft])).toBe(createDraft)
  })

  it('prefers draft tools over send tools', () => {
    expect(pickMailDraftTool([MAIL_TOOL, draftTool])).toBe(draftTool)
  })

  it('accepts save/compose style names containing draft', () => {
    const tool = { fullName: 'mcp__m__saveDraftV2', serverName: 'm', toolName: 'saveDraftV2', parameters: {} }
    expect(pickMailDraftTool([tool])).toBe(tool)
  })

  it('ignores send, move, delete and query tools even when they mention drafts', () => {
    const tools = [
      { fullName: 'mcp__m__send_draft', serverName: 'm', toolName: 'send_draft', parameters: {} },
      { fullName: 'mcp__m__move_draft', serverName: 'm', toolName: 'move_draft', parameters: {} },
      { fullName: 'mcp__m__list_drafts', serverName: 'm', toolName: 'list_drafts', parameters: {} },
      { fullName: 'mcp__m__delete_draft', serverName: 'm', toolName: 'delete_draft', parameters: {} },
      draftTool
    ]
    expect(pickMailDraftTool(tools)).toBe(draftTool)
    expect(pickMailDraftTool(tools.slice(0, 4))).toBeNull()
  })

  it('returns null when no draft tool is connected', () => {
    expect(pickMailDraftTool([MAIL_TOOL])).toBeNull()
    expect(
      pickMailDraftTool([{ fullName: 'mcp__db__query', serverName: 'db', toolName: 'query', parameters: {} }])
    ).toBeNull()
    expect(pickMailDraftTool(null)).toBeNull()
  })
})

describe('buildMailToolArgs', () => {
  it('maps text emails onto to/cc/subject/text', () => {
    const result = buildMailToolArgs(MAIL_TOOL, {
      to: ['a@example.com', 'b@example.com'],
      cc: 'c@example.com',
      subject: '周报',
      body: '正文',
      format: 'text'
    })
    expect(result.ok).toBe(true)
    expect(result.values).toEqual({
      to: 'a@example.com, b@example.com',
      cc: 'c@example.com',
      subject: '周报',
      text: '正文'
    })
  })

  it('maps html emails onto the html field', () => {
    const result = buildMailToolArgs(MAIL_TOOL, {
      to: 'a@example.com',
      subject: 'hi',
      body: '<b>hi</b>',
      format: 'html'
    })
    expect(result.ok).toBe(true)
    expect(result.values.html).toBe('<b>hi</b>')
    expect(result.values.text).toBeUndefined()
  })

  it('supports aliased field names', () => {
    const tool = {
      fullName: 'mcp__custom__send_mail',
      serverName: 'custom',
      toolName: 'send_mail',
      parameters: {
        properties: { recipients: {}, mail_subject: {}, plain_body: {}, cc_recipients: {} },
        required: ['recipients', 'mail_subject']
      }
    }
    const result = buildMailToolArgs(tool, {
      to: 'a@example.com',
      cc: 'b@example.com',
      subject: 's',
      body: 'b',
      format: 'text'
    })
    expect(result.ok).toBe(true)
    expect(result.values).toEqual({
      recipients: 'a@example.com',
      cc_recipients: 'b@example.com',
      mail_subject: 's',
      plain_body: 'b'
    })
  })

  it('flags missing required fields the schema cannot map', () => {
    const tool = {
      fullName: 'mcp__x__send_email',
      serverName: 'x',
      toolName: 'send_email',
      parameters: { properties: { to: {}, subject: {}, text: {} }, required: ['to', 'subject', 'from'] }
    }
    const result = buildMailToolArgs(tool, { to: 'a@example.com', subject: 's', body: 'b', format: 'text' })
    expect(result.ok).toBe(false)
    expect(result.missingRequired).toEqual(['from'])
  })

  it('flags unsupported fields', () => {
    const tool = {
      fullName: 'mcp__x__send_email',
      serverName: 'x',
      toolName: 'send_email',
      parameters: { properties: { to: {}, subject: {}, text: {} }, required: ['to'] }
    }
    const result = buildMailToolArgs(tool, {
      to: 'a@example.com',
      cc: 'b@example.com',
      subject: 's',
      body: 'b',
      format: 'text'
    })
    expect(result.ok).toBe(false)
    expect(result.unsupported).toEqual(['cc'])
  })

  it('bails out when the tool exposes no parameter schema', () => {
    const result = buildMailToolArgs(
      { fullName: 'mcp__x__send_email', toolName: 'send_email', parameters: {} },
      { to: 'a@example.com' }
    )
    expect(result.ok).toBe(false)
    expect(result.values).toEqual({})
  })
})
