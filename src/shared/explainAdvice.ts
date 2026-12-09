const MAX_ADVICE = 6
const PG_SEQ_SCAN_ROWS_WARN = 1000

const PG_FILTER_KEYWORDS = new Set([
  'and',
  'or',
  'not',
  'null',
  'true',
  'false',
  'is',
  'in',
  'any',
  'all',
  'like',
  'between',
  'case',
  'when',
  'then',
  'else',
  'end'
])

function parseJson(value) {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

function toNumber(value) {
  const num = Number(value)
  return Number.isFinite(num) ? num : 0
}

function quoteMysql(identifier) {
  return `\`${String(identifier).replace(/`/g, '``')}\``
}

function quotePg(identifier) {
  return `"${String(identifier).replace(/"/g, '""')}"`
}

function safeIndexName(...parts) {
  return parts
    .join('_')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60)
}

function dedupe(items, notes) {
  const seen = new Set()
  const result: any[] = []
  for (const item of items) {
    const key = `${item.code}|${item.table}|${(item.columns || []).join(',')}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push(item)
    if (result.length >= MAX_ADVICE) break
  }
  return { items: result, notes: Array.from(new Set(notes)) }
}

function mysqlConditionColumns(condition, table, alias) {
  if (typeof condition !== 'string') return []
  const columns: any[] = []
  const regex = /`([^`]+)`\.`([^`]+)`/g
  let match
  while ((match = regex.exec(condition))) {
    const qualifier = match[1]
    const column = match[2]
    if (qualifier !== alias && qualifier !== table) continue
    if (columns.includes(column)) continue
    columns.push(column)
    if (columns.length >= 2) break
  }
  return columns
}

function collectMysqlTables(node, tables) {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) {
    node.forEach((child) => collectMysqlTables(child, tables))
    return
  }
  if (node.table && typeof node.table === 'object') {
    tables.push(node.table)
    return
  }
  for (const value of Object.values(node)) {
    if (value && typeof value === 'object') collectMysqlTables(value, tables)
  }
}

function hasMysqlFlag(node, key) {
  if (!node || typeof node !== 'object') return false
  if (Array.isArray(node)) return node.some((child) => hasMysqlFlag(child, key))
  if (node[key] === true) return true
  return Object.values(node).some((value) => value && typeof value === 'object' && hasMysqlFlag(value, key))
}

function buildMysqlAdvice(plan) {
  const root = plan?.query_block || plan
  const tables: any[] = []
  collectMysqlTables(root, tables)
  const items: any[] = []
  const notes: any[] = []
  for (const table of tables) {
    if (table.access_type !== 'ALL') continue
    const tableName = typeof table.table_name === 'string' ? table.table_name : ''
    if (!tableName) continue
    const alias = typeof table.alias === 'string' && table.alias ? table.alias : tableName
    const columns = mysqlConditionColumns(table.attached_condition, tableName, alias)
    const ddl = columns.length
      ? `CREATE INDEX ${quoteMysql(safeIndexName('idx', tableName, ...columns))} ON ${quoteMysql(tableName)} (${columns
          .map(quoteMysql)
          .join(', ')})`
      : ''
    items.push({
      code: 'mysql-full-scan',
      table: tableName,
      columns,
      rows: toNumber(table.rows_examined_per_scan),
      ddl
    })
  }
  if (hasMysqlFlag(root, 'using_filesort')) notes.push('filesort')
  if (hasMysqlFlag(root, 'using_temporary_table')) notes.push('temporary')
  return dedupe(items, notes)
}

function collectPgNodes(node, nodes) {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) {
    node.forEach((child) => collectPgNodes(child, nodes))
    return
  }
  if (node['Node Type']) nodes.push(node)
  if (node.Plan && typeof node.Plan === 'object') collectPgNodes(node.Plan, nodes)
  if (Array.isArray(node.Plans)) node.Plans.forEach((child) => collectPgNodes(child, nodes))
}

function pgFilterColumns(filter) {
  if (typeof filter !== 'string') return []
  const columns: any[] = []
  const regex = /\b([A-Za-z_][A-Za-z0-9_]*)\s*(?:=|<>|!=|>=|<=|>|<|\bLIKE\b|\bILIKE\b|\bIN\b)/g
  let match
  while ((match = regex.exec(filter))) {
    const column = match[1]
    if (PG_FILTER_KEYWORDS.has(column.toLowerCase())) continue
    if (columns.includes(column)) continue
    columns.push(column)
    if (columns.length >= 2) break
  }
  return columns
}

function buildPgAdvice(plan) {
  const nodes: any[] = []
  collectPgNodes(plan, nodes)
  const items: any[] = []
  const notes: any[] = []
  for (const node of nodes) {
    const type = String(node['Node Type'] || '')
    if (type === 'Seq Scan') {
      const tableName = typeof node['Relation Name'] === 'string' ? node['Relation Name'] : ''
      const rows = toNumber(node['Plan Rows'] ?? node['Actual Rows'])
      if (!tableName || rows < PG_SEQ_SCAN_ROWS_WARN) continue
      const columns = pgFilterColumns(node.Filter)
      const ddl = columns.length
        ? `CREATE INDEX ${quotePg(safeIndexName('idx', tableName, ...columns))} ON ${quotePg(tableName)} (${columns
            .map(quotePg)
            .join(', ')})`
        : ''
      items.push({ code: 'pg-seq-scan', table: tableName, columns, rows, ddl })
    }
    if (typeof node['Sort Method'] === 'string' && /external/i.test(node['Sort Method'])) {
      notes.push('disk-sort')
    }
    if (node['Sort Space Type'] === 'Disk') notes.push('disk-sort')
  }
  return dedupe(items, notes)
}

function buildSqliteAdvice(rows) {
  const items: any[] = []
  for (const row of rows) {
    const detail = typeof row?.detail === 'string' ? row.detail : ''
    const match = /^SCAN\s+(?:TABLE\s+)?(\S+)/i.exec(detail)
    if (!match) continue
    items.push({ code: 'sqlite-scan', table: match[1], columns: [], rows: 0, ddl: '' })
  }
  return dedupe(items, [])
}

export function buildExplainAdvice(json, rows) {
  const plan = parseJson(json)
  if (Array.isArray(plan)) return buildPgAdvice(plan)
  if (plan && typeof plan === 'object' && (plan.query_block || plan.ordering_operation || plan.table)) {
    return buildMysqlAdvice(plan)
  }
  if (Array.isArray(rows)) return buildSqliteAdvice(rows)
  return { items: [], notes: [] }
}
