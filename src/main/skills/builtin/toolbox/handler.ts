import * as yaml from 'js-yaml'
import { CODEC_MODES, transformCodec } from '../../../../shared/codec'
import { TEXT_OPERATIONS, transformText } from '../../../../shared/textTools'
import { runRegex } from '../../../../shared/regexTester'
import { diffLines } from '../../../../shared/textDiff'
import { BUILTIN_TEMPLATES, filterTemplates, getTemplateById } from '../../../../shared/templates'
import {
  buildColorPalette,
  buildCssSnippet,
  computeHash,
  decodeJwt,
  formatJwtSummary,
  generateUuids,
  parseColorValue,
  verifyJwtHmac
} from '../../../../shared/devTools'

const MAX_TEXT_LENGTH = 200000
const MAX_OUTPUT = 20000
const MAX_LIMIT = 500
const DEFAULT_JSON_INDENT = 2
const MAX_JSON_INDENT = 10

const CODEC_MODES_SET = new Set(CODEC_MODES.map((mode) => mode.id))
const TEXT_OPERATIONS_SET = new Set(TEXT_OPERATIONS.map((operation) => operation.id))
const DIFF_PREFIX = { equal: '  ', add: '+ ', remove: '- ' }

function readText(value, field = 'text') {
  if (typeof value !== 'string') return { error: `${field} 必须是字符串` }
  if (value.length > MAX_TEXT_LENGTH) return { error: `${field} 超过上限（${MAX_TEXT_LENGTH} 字符）` }
  return { text: value }
}

function readLimit(value) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return 100
  return Math.min(MAX_LIMIT, Math.max(1, Math.round(parsed)))
}

function truncate(text) {
  if (text.length <= MAX_OUTPUT) return text
  return `${text.slice(0, MAX_OUTPUT)}\n…[输出已截断，共 ${text.length} 字符]`
}

function runCodec(params) {
  const mode = params.mode
  if (!CODEC_MODES_SET.has(mode)) {
    return { success: false, error: `mode 必须是 ${[...CODEC_MODES_SET].join('、')} 之一` }
  }
  const direction = params.direction === 'decode' ? 'decode' : 'encode'
  const input = readText(params.text)
  if (input.error) return { success: false, error: input.error }
  const result: any = transformCodec(mode, direction, input.text)
  if (!result.ok) return { success: false, error: `转换失败：${result.error}` }
  return {
    success: true,
    content: result.value,
    metadata: { action: 'codec', mode, direction, inputLength: input.text.length, outputLength: result.value.length }
  }
}

function runText(params) {
  if (!TEXT_OPERATIONS_SET.has(params.operation)) {
    return { success: false, error: `operation 必须是 ${[...TEXT_OPERATIONS_SET].join('、')} 之一` }
  }
  const input = readText(params.text)
  if (input.error) return { success: false, error: input.error }
  const value = transformText(params.operation, input.text)
  return {
    success: true,
    content: value,
    metadata: {
      action: 'text',
      operation: params.operation,
      inputLength: input.text.length,
      outputLength: value.length
    }
  }
}

function runRegexAction(params) {
  const input = readText(params.text)
  if (input.error) return { success: false, error: input.error }
  const result = runRegex(params.pattern, params.flags, input.text)
  if (!result.ok)
    return { success: false, error: `正则无效：${result.error}${result.detail ? `（${result.detail}）` : ''}` }

  const limit = Math.min(readLimit(params.limit), result.matches.length)
  const lines = [
    `正则 /${params.pattern}/${result.flags} 命中 ${result.matches.length} 处${result.truncated ? '（已达上限）' : ''}`
  ]
  for (const match of result.matches.slice(0, limit)) {
    const groups = match.groups.filter((group) => group !== null)
    lines.push(
      `- [${match.index}-${match.end}] ${JSON.stringify(match.value)}${
        groups.length ? ` 捕获组：${JSON.stringify(groups)}` : ''
      }`
    )
  }
  if (result.matches.length > limit) lines.push(`…仅显示前 ${limit} 处`)
  return {
    success: true,
    content: truncate(lines.join('\n')),
    metadata: { action: 'regex', matches: result.matches.length, shown: limit, truncated: result.truncated }
  }
}

function runDiffAction(params) {
  const left = readText(params.left, 'left')
  if (left.error) return { success: false, error: left.error }
  const right = readText(params.right, 'right')
  if (right.error) return { success: false, error: right.error }

  const result = diffLines(left.text, right.text, {
    ignoreCase: params.ignore_case === true,
    ignoreWhitespace: params.ignore_whitespace === true
  })
  const limit = readLimit(params.limit)
  const lines = [
    `新增 ${result.stats.added} 行，删除 ${result.stats.removed} 行，未变 ${result.stats.unchanged} 行${
      result.truncated ? '（内容过大，已按整段替换输出）' : ''
    }`
  ]
  for (const row of result.rows.slice(0, limit)) {
    lines.push(`${DIFF_PREFIX[row.type]}${row.text}`)
  }
  if (result.rows.length > limit) lines.push(`…仅显示前 ${limit} 行差异`)
  return {
    success: true,
    content: truncate(lines.join('\n')),
    metadata: {
      action: 'diff',
      ...result.stats,
      shown: Math.min(limit, result.rows.length),
      truncated: result.truncated
    }
  }
}

function runJson(params) {
  if (typeof params.json_string !== 'string' || !params.json_string.trim()) {
    return { success: false, error: '请提供要格式化的 JSON 字符串' }
  }
  const indent = params.indent === undefined || params.indent === null ? DEFAULT_JSON_INDENT : Number(params.indent)
  if (!Number.isInteger(indent) || indent < 0 || indent > MAX_JSON_INDENT) {
    return { success: false, error: `indent 必须是 0-${MAX_JSON_INDENT} 之间的整数` }
  }

  try {
    const formatted = JSON.stringify(JSON.parse(params.json_string), null, indent)
    return {
      success: true,
      content: formatted,
      metadata: {
        action: 'json',
        original_length: params.json_string.length,
        formatted_length: formatted.length,
        indent,
        valid: true
      }
    }
  } catch (error) {
    return { success: false, error: `JSON格式错误: ${error.message}`, metadata: { action: 'json', valid: false } }
  }
}

function runYaml(params) {
  if (typeof params.yaml_string !== 'string' || !params.yaml_string.trim()) {
    return { success: false, error: '请提供要验证的 YAML 字符串' }
  }
  const lineCount = params.yaml_string.split('\n').length

  try {
    yaml.load(params.yaml_string)
    return {
      success: true,
      content: 'YAML格式验证通过',
      metadata: { action: 'yaml', valid: true, errors: [], line_count: lineCount }
    }
  } catch (error) {
    const line = error.mark?.line === undefined ? null : error.mark.line + 1
    const column = error.mark?.column === undefined ? null : error.mark.column + 1
    const message = error.reason || error.message || '未知的 YAML 解析错误'
    const position = line === null ? '' : `第 ${line} 行${column === null ? '' : `第 ${column} 列`}：`

    return {
      success: true,
      content: `YAML格式错误：${position}${message}`,
      metadata: { action: 'yaml', valid: false, errors: [{ line, column, message }], line_count: lineCount }
    }
  }
}

function formatTeamSqlTemplate(template) {
  const status = template.status === 'active' ? '已启用' : '草稿'
  const variables =
    Array.isArray(template.variables) && template.variables.length ? template.variables.join('、') : '无变量'
  return `- [${status}] ${template.name}（${template.id}）${template.operateType} · ${template.engine} · v${template.version} · 变量：${variables}`
}

function formatEmailTemplate(template) {
  const format = template.format === 'html' ? 'HTML' : '纯文本'
  const to = Array.isArray(template.to) ? template.to.length : 0
  const cc = Array.isArray(template.cc) ? template.cc.length : 0
  const ccText = cc ? ` · 抄送 ${cc}` : ''
  return `- [邮件模板] ${template.name}（${template.id}）${format} · 收件人 ${to}${ccText} · 标题：${template.subject}`
}

async function runTemplateAction(params, context) {
  const listTeam = typeof context.sqlTemplatesList === 'function' ? context.sqlTemplatesList : null
  const listMail = typeof context.emailTemplatesList === 'function' ? context.emailTemplatesList : null
  const getMail = typeof context.emailTemplateGet === 'function' ? context.emailTemplateGet : null
  const templateId = typeof params.template_id === 'string' ? params.template_id.trim() : ''

  if (templateId) {
    const template = getTemplateById(BUILTIN_TEMPLATES, templateId)
    if (template) {
      return {
        success: true,
        content: template.content,
        metadata: { action: 'template', templateId: template.id, targetPath: template.targetPath || '' }
      }
    }
    if (listTeam) {
      const teamTemplates = await listTeam()
      const teamTemplate = Array.isArray(teamTemplates)
        ? teamTemplates.find((item) => item.id === templateId)
        : undefined
      if (teamTemplate) {
        return {
          success: true,
          content: teamTemplate.body,
          metadata: {
            action: 'template',
            templateId: teamTemplate.id,
            source: 'team-sql',
            name: teamTemplate.name,
            status: teamTemplate.status,
            variables: teamTemplate.variables
          }
        }
      }
    }
    if (getMail) {
      const mailTemplate = await getMail(templateId)
      if (mailTemplate) {
        return {
          success: true,
          content: mailTemplate.body,
          metadata: {
            action: 'template',
            templateId: mailTemplate.id,
            source: 'email',
            name: mailTemplate.name,
            subject: mailTemplate.subject,
            format: mailTemplate.format,
            to: mailTemplate.to,
            cc: mailTemplate.cc
          }
        }
      }
    }
    return { success: false, error: `未找到模板：${params.template_id}` }
  }

  const query = typeof params.query === 'string' ? params.query : ''
  const builtinMatches = filterTemplates(BUILTIN_TEMPLATES, query, 'all')
  const teamMatches = listTeam ? (await listTeam({ query })) || [] : []
  const mailMatches = listMail ? (await listMail({ query })) || [] : []
  const total = teamMatches.length + builtinMatches.length + mailMatches.length
  const headerParts = []
  if (listTeam) headerParts.push(`团队 SQL ${teamMatches.length}`)
  if (listMail) headerParts.push(`邮件模板 ${mailMatches.length}`)
  const lines = []
  if (headerParts.length) {
    headerParts.push(`内置 ${builtinMatches.length}`)
    lines.push(`共 ${total} 个模板（${headerParts.join(' · ')}）`)
  } else {
    lines.push(`共 ${total} 个模板`)
  }
  if (teamMatches.length) {
    lines.push('[团队 SQL 模板]')
    for (const template of teamMatches) lines.push(formatTeamSqlTemplate(template))
  }
  if (mailMatches.length) {
    lines.push('[邮件模板]')
    for (const template of mailMatches) lines.push(formatEmailTemplate(template))
  }
  if (builtinMatches.length) {
    if (headerParts.length) lines.push('[内置模板]')
    for (const template of builtinMatches) {
      lines.push(`- ${template.id}：${template.name}（${template.description}）${template.targetPath || '仅复制'}`)
    }
  }
  return {
    success: true,
    content: truncate(lines.join('\n')),
    metadata: {
      action: 'template',
      count: total,
      teamCount: teamMatches.length,
      emailCount: mailMatches.length,
      builtinCount: builtinMatches.length
    }
  }
}

async function runJwt(params) {
  const input = readText(params.token, 'token')
  if (input.error) return { success: false, error: input.error }
  const decoded = decodeJwt(input.text)
  if (!decoded.ok) return { success: false, error: decoded.error }

  const secret = typeof params.secret === 'string' ? params.secret : ''
  let signatureValid: boolean | null = null
  let signatureNote = ''
  if (secret) {
    const verified = await verifyJwtHmac(input.text, secret)
    if (verified.ok) {
      signatureValid = verified.valid
      signatureNote = verified.valid ? '签名有效' : '签名无效'
    } else {
      signatureNote = verified.error
    }
  }
  const content = formatJwtSummary(decoded) + (signatureNote ? `\n\n签名校验：${signatureNote}` : '')
  return {
    success: true,
    content: truncate(content),
    metadata: {
      action: 'jwt',
      algorithm: decoded.algorithm,
      status: decoded.status,
      expired: decoded.expired,
      signatureValid
    }
  }
}

async function runHash(params) {
  const result = await computeHash({
    text: typeof params.text === 'string' ? params.text : '',
    algorithm: params.algorithm || 'sha256',
    secret: params.secret || '',
    output: params.output || 'hex'
  })
  if (!result.ok) return { success: false, error: result.error }
  return {
    success: true,
    content: result.value,
    metadata: {
      action: 'hash',
      algorithm: result.algorithm,
      mode: result.mode,
      encoding: result.encoding
    }
  }
}

function runUuid(params) {
  const result = generateUuids({
    format: params.format || 'uuid',
    count: params.count ?? 1,
    uppercase: params.uppercase === true
  })
  if (!result.ok) return { success: false, error: result.error }
  return {
    success: true,
    content: result.values.join('\n'),
    metadata: { action: 'uuid', format: result.format, count: result.values.length }
  }
}

function runColor(params) {
  const color = parseColorValue(params.color)
  if (!color.ok) return { success: false, error: color.error }
  const palette = buildColorPalette(color)
  if (!palette.ok) return { success: false, error: palette.error }
  const lines = [
    `HEX：${color.a < 1 ? color.alphaHex : color.hex}`,
    `RGB：${color.rgb}`,
    `RGBA：${color.rgba}`,
    `HSL：${color.hsl}`,
    `HSLA：${color.hsla}`,
    '',
    '色板：',
    ...palette.palette.map((item) => `- ${item.step}: ${item.hex}`)
  ]
  return {
    success: true,
    content: lines.join('\n'),
    metadata: {
      action: 'color',
      hex: color.hex,
      rgb: color.rgb,
      hsl: color.hsl,
      palette: palette.palette.map((item) => ({ step: item.step, hex: item.hex }))
    }
  }
}

function runCss(params) {
  const result = buildCssSnippet({
    kind: params.css_kind || 'gradient',
    from: params.color_a,
    to: params.color_b,
    color: params.color,
    angle: params.angle,
    x: params.x,
    y: params.y,
    blur: params.blur,
    spread: params.spread,
    inset: params.inset === true,
    opacity: params.glass_opacity,
    borderOpacity: params.border_opacity,
    radius: params.radius
  })
  if (!result.ok) return { success: false, error: result.error }
  return {
    success: true,
    content: result.css,
    metadata: { action: 'css', kind: result.kind }
  }
}

export default async function handler(params, context: any = {}) {
  switch (params.action) {
    case 'codec':
      return runCodec(params)
    case 'text':
      return runText(params)
    case 'regex':
      return runRegexAction(params)
    case 'diff':
      return runDiffAction(params)
    case 'template':
      return runTemplateAction(params, context)
    case 'json':
      return runJson(params)
    case 'yaml':
      return runYaml(params)
    case 'jwt':
      return runJwt(params)
    case 'hash':
      return runHash(params)
    case 'uuid':
      return runUuid(params)
    case 'color':
      return runColor(params)
    case 'css':
      return runCss(params)
    default:
      return {
        success: false,
        error: 'action 必须是 codec、text、regex、diff、template、json、yaml、jwt、hash、uuid、color 或 css'
      }
  }
}
