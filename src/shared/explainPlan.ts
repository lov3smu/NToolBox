const MYSQL_CONTAINER_LABELS = {
  nested_loop: '嵌套循环',
  grouping_operation: '分组',
  ordering_operation: '排序',
  duplicates_removal: '去重',
  union_result: '合并',
  materialized_from_subquery: '物化子查询',
  attached_subqueries: '关联子查询',
  optimized_away_subqueries: '已优化子查询',
  query_specifications: '查询规格'
}

function emptyNode(title, tag = '') {
  return { title, tag, metrics: [], children: [] }
}

function pushMetric(metrics, label, value) {
  if (value === null || value === undefined || value === '') return
  metrics.push({ label, value: String(value) })
}

function textOf(value) {
  if (value === null || value === undefined) return ''
  if (Array.isArray(value)) return value.map(textOf).filter(Boolean).join(', ')
  if (typeof value === 'object') return Object.values(value).map(textOf).filter(Boolean).join(', ')
  return String(value)
}

function mySqlMetrics(source) {
  const metrics: any[] = []
  const cost = source.cost_info || {}
  pushMetric(metrics, '扫描行数', source.rows_examined_per_scan)
  pushMetric(metrics, '产出行数', source.rows_produced_per_join)
  if (cost.query_cost != null) pushMetric(metrics, '代价', cost.query_cost)
  else if (cost.read_cost != null || cost.eval_cost != null)
    pushMetric(metrics, '代价', [cost.read_cost, cost.eval_cost].filter((v) => v != null).join(' / '))
  if (source.filtered != null && Number(source.filtered) < 100) pushMetric(metrics, '过滤比例', `${source.filtered}%`)
  if (source.using_filesort) pushMetric(metrics, '文件排序', 'yes')
  if (source.using_temporary_table) pushMetric(metrics, '临时表', 'yes')
  return metrics
}

function mysqlTableNode(table) {
  const access = table.access_type ? String(table.access_type) : ''
  const node = emptyNode(access && access !== 'ALL' ? '索引访问' : '全表扫描', table.table_name || '')
  if (access) pushMetric(node.metrics, '访问方式', access)
  pushMetric(node.metrics, '使用索引', table.key)
  pushMetric(node.metrics, '扫描行数', table.rows_examined_per_scan)
  pushMetric(node.metrics, '产出行数', table.rows_produced_per_join)
  const cost = table.cost_info || {}
  if (cost.read_cost != null || cost.eval_cost != null)
    pushMetric(node.metrics, '代价', [cost.read_cost, cost.eval_cost].filter((v) => v != null).join(' / '))
  if (table.filtered != null && Number(table.filtered) < 100) pushMetric(node.metrics, '过滤比例', `${table.filtered}%`)
  pushMetric(node.metrics, '过滤条件', textOf(table.attached_condition))
  return node
}

function mysqlEntryNode(entry) {
  if (!entry || typeof entry !== 'object') return null
  if (entry.table) return mysqlTableNode(entry.table)
  if (entry.query_block) return mysqlBlockNode(entry.query_block)
  return mysqlObjectNode(entry, '查询块')
}

function mysqlChildren(source) {
  const children: any[] = []
  for (const key of Object.keys(source)) {
    const value = source[key]
    if (!value || typeof value !== 'object') continue
    if (key === 'table') {
      children.push(mysqlTableNode(value))
      continue
    }
    if (key === 'query_block') {
      children.push(mysqlBlockNode(value))
      continue
    }
    const label = MYSQL_CONTAINER_LABELS[key]
    if (!label) continue
    if (Array.isArray(value)) {
      children.push({
        ...emptyNode(label),
        children: value.map((item) => mysqlEntryNode(item)).filter(Boolean)
      })
      continue
    }
    children.push(mysqlObjectNode(value, label))
  }
  return children
}

function mysqlObjectNode(source, title) {
  const node = emptyNode(title, '')
  node.metrics = mySqlMetrics(source)
  node.children = mysqlChildren(source)
  return node
}

function mysqlBlockNode(block) {
  const node = mysqlObjectNode(block, '查询块')
  if (block && block.select_id != null) node.tag = `#${block.select_id}`
  return node
}

function postgresNode(plan) {
  const node = emptyNode(plan['Node Type'] || 'Plan', plan['Relation Name'] || '')
  if (plan['Join Type'] && plan['Join Type'] !== 'Inner') pushMetric(node.metrics, '连接类型', plan['Join Type'])
  pushMetric(node.metrics, '扫描行数', plan['Plan Rows'])
  pushMetric(node.metrics, '代价', plan['Total Cost'])
  pushMetric(node.metrics, '实际行数', plan['Actual Rows'])
  pushMetric(node.metrics, '排序', textOf(plan['Sort Key']))
  pushMetric(node.metrics, '索引条件', textOf(plan['Index Cond']))
  pushMetric(node.metrics, '哈希条件', textOf(plan['Hash Cond']))
  pushMetric(node.metrics, '过滤条件', textOf(plan['Filter']))
  node.children = (plan.Plans || []).map((child) => postgresNode(child))
  return node
}

function sqliteRootNode(rows) {
  if (!Array.isArray(rows) || !rows.length) return null
  const first = rows[0]
  if (!first || typeof first !== 'object' || !('detail' in first) || !('id' in first)) return null
  const nodes = new Map()
  const roots: any[] = []
  for (const row of rows) {
    const node = emptyNode(String(row.detail ?? ''))
    const parent = row.parent != null && row.parent !== row.id ? nodes.get(row.parent) : null
    if (parent) parent.children.push(node)
    else roots.push(node)
    nodes.set(row.id, node)
  }
  if (!roots.length) return null
  return { ...emptyNode('查询计划'), children: roots }
}

export function buildExplainPlan(json, rows) {
  let source = json
  if (typeof source === 'string') {
    try {
      source = JSON.parse(source)
    } catch {
      source = null
    }
  }
  if (Array.isArray(source)) {
    const plan = source[0]?.Plan
    if (plan && typeof plan === 'object') return { ...emptyNode('查询计划'), children: [postgresNode(plan)] }
  } else if (source && typeof source === 'object' && source.query_block) {
    return mysqlBlockNode(source.query_block)
  }
  return sqliteRootNode(rows)
}
