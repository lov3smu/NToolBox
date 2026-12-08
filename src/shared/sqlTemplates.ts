import { matchKeyword } from './keywordMatch.js'
import { extractTemplateVariables, fillTemplate } from './templates.js'

export const SQL_TEMPLATE_STATUSES = Object.freeze(['draft', 'active'])

export const SQL_TEMPLATE_ENGINES = Object.freeze(['any', 'mysql', 'postgres', 'sqlite'])

export const SQL_TEMPLATE_ENGINE_NAMES = Object.freeze({
  any: '通用',
  mysql: 'MySQL',
  postgres: 'PostgreSQL',
  sqlite: 'SQLite'
})

export const SQL_TEMPLATE_OPERATE_TYPES = Object.freeze(['FIX', 'PUBLISH', 'QUERY'])

export const SQL_TEMPLATE_STATUS_NAMES = Object.freeze({
  draft: '草稿',
  active: '已启用'
})

export const SQL_TEMPLATE_SOURCE_KINDS = Object.freeze(['manual', 'script', 'query', 'text', 'import'])

export const SQL_TEMPLATE_LIMITS = Object.freeze({
  name: 120,
  description: 500,
  body: 20000,
  variableName: 64,
  variables: 30,
  tags: 8,
  tag: 24,
  history: 5
})

export const SQL_TEMPLATE_SIMILARITY_THRESHOLD = 0.9

const VARIABLE_NAME_PATTERN = /^[^{}\n\r]{1,64}$/
const ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/
const QUERY_KEYWORDS = new Set(['WITH', 'SELECT', 'SHOW', 'EXPLAIN', 'DESCRIBE', 'DESC', 'PRAGMA'])
const WRITE_KEYWORDS = new Set([
  'INSERT',
  'UPDATE',
  'DELETE',
  'REPLACE',
  'MERGE',
  'DROP',
  'ALTER',
  'CREATE',
  'TRUNCATE',
  'GRANT',
  'REVOKE',
  'CALL',
  'EXEC',
  'EXECUTE',
  'LOCK',
  'UNLOCK'
])

function trimText(value, limit) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : ''
}

const TAG_SPLIT_PATTERN = /[,，、;；/|\s]+/

export function normalizeSqlTemplateTags(tags = undefined) {
  const list = typeof tags === 'string' ? tags.split(TAG_SPLIT_PATTERN) : Array.isArray(tags) ? tags : []
  const result: any[] = []
  for (const raw of list) {
    const tag = trimText(raw, SQL_TEMPLATE_LIMITS.tag)
    if (tag && !result.includes(tag)) result.push(tag)
  }
  return result.slice(0, SQL_TEMPLATE_LIMITS.tags)
}

function scanSql(input) {
  let code = ''
  let text = ''
  let index = 0
  const length = input.length
  while (index < length) {
    const char = input[index]
    const next = input[index + 1]
    if (char === '-' && next === '-') {
      const end = input.indexOf('\n', index)
      code += ' '
      text += ' '
      index = end === -1 ? length : end
      continue
    }
    if (char === '/' && next === '*') {
      const end = input.indexOf('*/', index + 2)
      code += ' '
      text += ' '
      index = end === -1 ? length : end + 2
      continue
    }
    if (char === "'" || char === '"' || char === '`') {
      const quote = char
      code += ' '
      text += char
      index += 1
      while (index < length) {
        const current = input[index]
        text += current
        if (current === quote) {
          if (quote !== '`' && input[index + 1] === quote) {
            text += input[index + 1]
            index += 2
            continue
          }
          index += 1
          break
        }
        index += 1
      }
      continue
    }
    code += char
    text += char
    index += 1
  }
  return { code, text }
}

export function canonicalSql(body) {
  if (typeof body !== 'string') return ''
  return scanSql(body).text.replace(/\s+/g, ' ').trim().toLowerCase()
}

export function sqlTemplateHash(body) {
  const source = canonicalSql(body)
  let hash = 0x811c9dc5
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function sqlTokens(body) {
  const source = canonicalSql(body)
  return new Set(source.match(/[a-z0-9_]+|[\u4e00-\u9fa5]+/g) || [])
}

export function sqlTemplateSimilarity(left, right) {
  const a = sqlTokens(left)
  const b = sqlTokens(right)
  if (!a.size || !b.size) return 0
  let intersection = 0
  for (const token of a) {
    if (b.has(token)) intersection += 1
  }
  return intersection / (a.size + b.size - intersection)
}

export function stripSqlScriptScaffold(text) {
  if (typeof text !== 'string' || !text.trim()) return ''
  const lines = text.split(/\r?\n/)
  const kept: any[] = []
  let skipHistory = false
  for (const line of lines) {
    const trimmed = line.trim()
    if (skipHistory) {
      if (trimmed.endsWith(';')) skipHistory = false
      continue
    }
    if (!trimmed) {
      kept.push('')
      continue
    }
    if (/^--\s*(please use utf8|script usage:|script author:|creation time:|请在此处添加sql语句)/i.test(trimmed)) {
      continue
    }
    if (/^(use\s+.+|begin|commit|start\s+transaction|rollback)\s*;?$/i.test(trimmed)) continue
    if (/^set\s+@author\s*=/i.test(trimmed)) continue
    if (/^insert\s+into\s+`?t_script_history`?/i.test(trimmed)) {
      skipHistory = !trimmed.endsWith(';')
      continue
    }
    kept.push(line)
  }
  return kept
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function validateSqlTemplateBody(body, operateType = 'PUBLISH') {
  const errors: any[] = []
  const source = typeof body === 'string' ? body.trim() : ''
  if (!source) {
    errors.push('模板内容不能为空')
    return { ok: false, errors }
  }
  if (source.length > SQL_TEMPLATE_LIMITS.body) {
    errors.push(`模板内容不能超过 ${SQL_TEMPLATE_LIMITS.body} 字符`)
    return { ok: false, errors }
  }
  if (source.includes('\u0000')) errors.push('模板内容包含非法字符')
  const { code } = scanSql(source)
  const scaffoldPattern =
    /(^|\n)\s*(use\s+\S+\s*;|begin\s*;|commit\s*;|start\s+transaction\s*;|set\s+@author\s*=|insert\s+into\s+`?t_script_history`?)/i
  if (scaffoldPattern.test(code)) {
    errors.push('模板不应包含脚本脚手架（USE / BEGIN / COMMIT / @author / t_script_history）')
  }
  if (operateType === 'QUERY') {
    const firstMatch = code.match(/[a-z]+/i)
    const first = firstMatch ? firstMatch[0].toUpperCase() : ''
    if (!QUERY_KEYWORDS.has(first)) {
      errors.push('查询模板必须以 SELECT / WITH / SHOW / EXPLAIN / DESCRIBE / PRAGMA 开头')
    }
    const keywords: string[] = code.match(/[a-z_]+/gi) || []
    const writeKeyword = keywords.find((keyword) => WRITE_KEYWORDS.has(keyword.toUpperCase()))
    if (writeKeyword) errors.push(`查询模板不能包含 ${writeKeyword.toUpperCase()} 等写入语句`)
  }
  return { ok: errors.length === 0, errors }
}

function normalizeStatus(value) {
  return SQL_TEMPLATE_STATUSES.includes(value) ? value : 'draft'
}

function normalizeHistory(history) {
  if (!Array.isArray(history)) return []
  return history
    .filter((entry) => entry && typeof entry.body === 'string' && entry.body.trim())
    .map((entry) => ({
      version: Math.max(1, Math.floor(Number(entry.version)) || 1),
      body: entry.body.slice(0, SQL_TEMPLATE_LIMITS.body),
      updatedAt: Math.floor(Number(entry.updatedAt)) || 0
    }))
    .slice(-SQL_TEMPLATE_LIMITS.history)
}

export function normalizeSqlTemplate(input = undefined) {
  if (!input || typeof input !== 'object') return null
  const body = typeof input.body === 'string' ? input.body.trim().slice(0, SQL_TEMPLATE_LIMITS.body) : ''
  const variables = extractTemplateVariables(body)
  const source = input.source && typeof input.source === 'object' ? input.source : {}
  return {
    id: typeof input.id === 'string' && ID_PATTERN.test(input.id) ? input.id : '',
    name: trimText(input.name, SQL_TEMPLATE_LIMITS.name),
    description: trimText(input.description, SQL_TEMPLATE_LIMITS.description),
    engine: SQL_TEMPLATE_ENGINES.includes(input.engine) ? input.engine : 'any',
    operateType: SQL_TEMPLATE_OPERATE_TYPES.includes(input.operateType) ? input.operateType : 'PUBLISH',
    status: normalizeStatus(input.status),
    body,
    variables,
    tags: normalizeSqlTemplateTags(input.tags),
    version: Math.max(1, Math.floor(Number(input.version)) || 1),
    hash: sqlTemplateHash(body),
    usageCount: Math.max(0, Math.floor(Number(input.usageCount)) || 0),
    lastUsedAt: Math.max(0, Math.floor(Number(input.lastUsedAt)) || 0),
    createdAt: Math.max(0, Math.floor(Number(input.createdAt)) || 0),
    updatedAt: Math.max(0, Math.floor(Number(input.updatedAt)) || 0),
    history: normalizeHistory(input.history),
    source: {
      kind: SQL_TEMPLATE_SOURCE_KINDS.includes(source.kind) ? source.kind : 'manual',
      ref: trimText(source.ref, 500)
    }
  }
}

export function validateSqlTemplate(template) {
  const errors: any[] = []
  if (!template || typeof template !== 'object') return { ok: false, errors: ['模板数据无效'] }
  if (!template.name) errors.push('模板名称不能为空')
  else if (template.name.length > SQL_TEMPLATE_LIMITS.name) errors.push('模板名称过长')
  if (!SQL_TEMPLATE_ENGINES.includes(template.engine)) errors.push('数据库引擎取值无效')
  if (!SQL_TEMPLATE_OPERATE_TYPES.includes(template.operateType)) errors.push('操作类型取值无效')
  const derived = extractTemplateVariables(template.body || '')
  if (derived.length > SQL_TEMPLATE_LIMITS.variables) {
    errors.push(`模板变量不能超过 ${SQL_TEMPLATE_LIMITS.variables} 个`)
  }
  const invalidName = derived.find((name) => !VARIABLE_NAME_PATTERN.test(name))
  if (invalidName) errors.push(`变量名不合法：${invalidName}`)
  const declared = Array.isArray(template.variables) ? template.variables : derived
  const declaredSet = new Set(declared)
  if (declaredSet.size !== declared.length) errors.push('模板变量存在重复')
  if (declaredSet.size !== derived.length || derived.some((name) => !declaredSet.has(name))) {
    errors.push('模板变量与内容占位符不一致')
  }
  errors.push(...validateSqlTemplateBody(template.body, template.operateType).errors)
  return { ok: errors.length === 0, errors }
}

export function fillSqlTemplate(template, values: any = {}) {
  const body = template && typeof template.body === 'string' ? template.body : ''
  const names = extractTemplateVariables(body)
  const source = values && typeof values === 'object' ? values : {}
  const provided: any = {}
  for (const [rawKey, rawValue] of Object.entries(source)) {
    const key = typeof rawKey === 'string' ? rawKey.trim() : ''
    if (!key) continue
    if (rawValue === null || rawValue === undefined) continue
    const text = typeof rawValue === 'string' ? rawValue : String(rawValue)
    if (text.trim()) provided[key] = text
  }
  const sql = fillTemplate(body, provided)
  const missing = names.filter((name) => !provided[name])
  return { sql, missing, unresolved: extractTemplateVariables(sql) }
}

export function matchSqlTemplateKeyword(template, keyword) {
  const item = template && typeof template === 'object' ? template : {}
  return matchKeyword([item.name, item.description, item.body, ...(Array.isArray(item.tags) ? item.tags : [])], keyword)
}

export function extractJsonObject(content) {
  const text = typeof content === 'string' ? content.trim() : ''
  if (!text) return ''
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const source = fenced ? fenced[1].trim() : text
  const start = source.indexOf('{')
  const end = source.lastIndexOf('}')
  if (start === -1 || end <= start) return ''
  return source.slice(start, end + 1)
}

export function parseSqlTemplateDraft(content) {
  const json = extractJsonObject(content)
  if (!json) return { ok: false, error: '模型未返回有效的 JSON 模板' }
  let parsed
  try {
    parsed = JSON.parse(json)
  } catch {
    return { ok: false, error: '模型返回的 JSON 无法解析' }
  }
  const template = normalizeSqlTemplate({
    ...parsed,
    status: 'draft',
    source: { kind: typeof parsed?.source?.kind === 'string' ? parsed.source.kind : 'manual' }
  })
  const validation = validateSqlTemplate(template)
  if (!validation.ok) return { ok: false, error: validation.errors.join('；') }
  return { ok: true, template }
}

function portableTemplate(template) {
  return {
    id: template.id,
    name: template.name,
    description: template.description,
    engine: template.engine,
    operateType: template.operateType,
    body: template.body,
    tags: template.tags,
    status: template.status,
    version: template.version,
    createdAt: template.createdAt,
    updatedAt: template.updatedAt
  }
}

export function buildSqlTemplateExport(templates) {
  const list = Array.isArray(templates) ? templates : []
  return {
    ntbSqlTemplates: 1,
    exportedAt: Date.now(),
    templates: list.map(portableTemplate)
  }
}

export function normalizeSqlTemplateImport(payload = undefined) {
  const list = Array.isArray(payload) ? payload : payload?.templates
  if (!Array.isArray(list)) return { ok: false, error: '导入内容不是有效的 SQL 模板文件', templates: [], invalid: [] }
  const templates: any[] = []
  const invalid: any[] = []
  for (const item of list) {
    const template = normalizeSqlTemplate({ ...item, status: 'draft', source: { kind: 'import' } })
    const validation = template ? validateSqlTemplate(template) : { ok: false, errors: ['模板数据无效'] }
    if (template && validation.ok) templates.push(template)
    else invalid.push({ name: trimText(item?.name, 120), errors: validation.errors })
  }
  return { ok: true, templates, invalid }
}
