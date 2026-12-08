// 单表 SELECT 来源解析与唯一键挑选（纯函数）

export function unquoteSqlIdentifier(value) {
  return String(value || '')
    .replace(/`{2}/g, '`')
    .replace(/^`|`$/g, '')
}

export function parseSimpleSelectSource(sql) {
  const text = String(sql || '')
    .trim()
    .replace(/;\s*$/, '')
  const cleaned = text.replace(/^(?:\/\*[\s\S]*?\*\/|--[^\n]*(?:\n|$)|#[^\n]*(?:\n|$)|\s)+/, '')
  if (!/^select\b/i.test(cleaned)) return null
  if (/\b(union|join|group\s+by|having|distinct|into\s+(?:outfile|dumpfile))\b/i.test(cleaned)) return null

  const fromMatch = /\bfrom\s+(`(?:[^`]|``)+`|[A-Za-z0-9_$]+)(?:\s*\.\s*(`(?:[^`]|``)+`|[A-Za-z0-9_$]+))?/i.exec(
    cleaned
  )
  if (!fromMatch) return null

  const selectPart = cleaned
    .slice(0, fromMatch.index)
    .replace(/^select\s+/i, '')
    .trim()
  if (!selectPart) return null
  for (const item of selectPart.split(',')) {
    const expression = item.trim()
    if (!expression) return null
    if (!/^(?:(?:`(?:[^`]|``)+`|[A-Za-z0-9_$]+)\s*\.\s*)?(?:\*|`(?:[^`]|``)+`|[A-Za-z0-9_$]+)$/.test(expression)) {
      return null
    }
  }

  let rest = cleaned.slice(fromMatch.index + fromMatch[0].length)
  const aliasMatch = /^\s+(?:as\s+)?(`(?:[^`]|``)+`|[A-Za-z0-9_$]+)/i.exec(rest)
  if (aliasMatch) {
    const alias = unquoteSqlIdentifier(aliasMatch[1])
    if (!/^(where|order|limit|for|lock|group|having|union|join|into|procedure)$/i.test(alias)) {
      rest = rest.slice(aliasMatch[0].length)
    }
  }
  if (/^\s*[,()]/.test(rest)) return null

  const first = unquoteSqlIdentifier(fromMatch[1])
  const second = fromMatch[2] ? unquoteSqlIdentifier(fromMatch[2]) : ''
  return second ? { database: first, tableName: second } : { database: '', tableName: first }
}

export function findUniqueKey(meta) {
  const columnMap = new Map<string, any>((meta.columns || []).map((column: any) => [column.name, column]))
  for (const index of meta.indexes || []) {
    if (!index.unique || index.primary || !index.columns?.length) continue
    if (index.columns.every((name) => columnMap.get(name)?.nullable === false)) {
      return [...index.columns]
    }
  }
  return []
}
