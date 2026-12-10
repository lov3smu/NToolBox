import { t } from '@/i18n'

// 库.表 限定名解析：文档限定符扫描、光标前限定符回溯、跨库命名空间构造（纯函数）

const QUALIFIER_PATTERN = /(?:`([^`]+)`|"([^"]+)"|([\w$]+))\s*\./g

export function unquoteIdentifier(value) {
  const text = String(value ?? '').trim()
  if (text.length > 1) {
    const first = text[0]
    if ((first === '`' || first === '"') && text.endsWith(first)) return text.slice(1, -1)
  }
  return text
}

// 收集文档里所有 `限定符.` 形式的段首名称（去重、忽略大小写）
export function collectQualifierNames(text) {
  const source = String(text || '')
  const names: string[] = []
  const seen = new Set<string>()
  QUALIFIER_PATTERN.lastIndex = 0
  let match = QUALIFIER_PATTERN.exec(source)
  while (match) {
    const name = unquoteIdentifier(match[1] ?? match[2] ?? match[3])
    const key = name.toLowerCase()
    if (name && !seen.has(key)) {
      seen.add(key)
      names.push(name)
    }
    match = QUALIFIER_PATTERN.exec(source)
  }
  return names
}

// 限定符若命中已知数据库名则返回真实库名（大小写不敏感），否则返回空串
export function matchDatabaseName(qualifier, databases) {
  const key = unquoteIdentifier(qualifier).toLowerCase()
  if (!key) return ''
  for (const database of databases || []) {
    const name = String(database ?? '')
    if (name && name.toLowerCase() === key) return name
  }
  return ''
}

// 读取 index 之前紧邻的 `限定符.`（支持反引号/双引号与点两侧空格），无限定符返回空串
export function qualifierBefore(text, index) {
  const source = String(text || '')
  let cursor = index - 1
  while (cursor >= 0 && /\s/.test(source[cursor])) cursor--
  if (cursor < 0 || source[cursor] !== '.') return ''
  cursor--
  while (cursor >= 0 && /\s/.test(source[cursor])) cursor--
  if (cursor < 0) return ''

  const closing = source[cursor]
  if (closing === '`' || closing === '"') {
    const open = source.lastIndexOf(closing, cursor - 1)
    return open === -1 ? '' : source.slice(open + 1, cursor)
  }

  let start = cursor
  while (start >= 0 && /[\w$]/.test(source[start])) start--
  return source.slice(start + 1, cursor + 1)
}

// 为其它库构造只含表名的命名空间：既让 `库.表` 能按该库校验存在性，
// 又因为没有 children 而不会被语义诊断的末段回退匹配到，避免非限定名跨库串味
export function buildTableNamespace(tableNames) {
  const namespace: Record<string, any> = {}
  for (const rawName of tableNames || []) {
    const name = String(rawName ?? '')
    if (!name || namespace[name]) continue
    namespace[name] = {
      self: { label: name, type: 'class', detail: t('表') },
      children: undefined
    }
  }
  return namespace
}
