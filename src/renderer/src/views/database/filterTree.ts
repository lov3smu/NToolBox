// 表筛选条件树：条件与分组嵌套的纯函数（规范化、序列化、统计、校验、摘要）
export type FilterConnector = 'AND' | 'OR'

export interface FilterCondition {
  field: string
  operator: string
  value?: any
  connector?: FilterConnector
}

export interface FilterGroup {
  children: FilterNode[]
  connector?: FilterConnector
  collapsed?: boolean
}

export type FilterNode = FilterCondition | FilterGroup

export const FILTER_GROUP_MAX_DEPTH = 3

export function isFilterGroup(node: FilterNode | null | undefined): node is FilterGroup {
  return Boolean(node) && Array.isArray((node as FilterGroup).children)
}

export function createFilterCondition(field = '', operator = '='): FilterCondition {
  return { field, operator, value: '', connector: 'AND' }
}

export function createFilterGroup(connector: FilterConnector = 'AND'): FilterGroup {
  return { connector, children: [] }
}

export function cloneFilterTree(nodes: FilterNode[] | null | undefined): FilterNode[] {
  return (Array.isArray(nodes) ? nodes : []).map((node) =>
    isFilterGroup(node) ? { ...node, children: cloneFilterTree(node.children) } : { ...node }
  )
}

export function normalizeFilterTree(nodes: FilterNode[] | null | undefined): FilterNode[] {
  if (!Array.isArray(nodes)) return []
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue
    if (!node.connector) node.connector = 'AND'
    if (isFilterGroup(node)) {
      if (!Array.isArray(node.children)) node.children = []
      normalizeFilterTree(node.children)
    }
  }
  return nodes
}

function walkConditions(nodes: FilterNode[] | null | undefined, visit: (_condition: FilterCondition) => void) {
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node || typeof node !== 'object') continue
    if (isFilterGroup(node)) walkConditions(node.children, visit)
    else visit(node)
  }
}

export function countFilterConditions(nodes: FilterNode[] | null | undefined): number {
  let count = 0
  walkConditions(nodes, (condition) => {
    if (condition.field) count += 1
  })
  return count
}

export function fieldFilterCount(nodes: FilterNode[] | null | undefined, field: string): number {
  let count = 0
  walkConditions(nodes, (condition) => {
    if (condition.field === field) count += 1
  })
  return count
}

export function findConditionByField(nodes: FilterNode[] | null | undefined, field: string): FilterCondition | null {
  let found: FilterCondition | null = null
  walkConditions(nodes, (condition) => {
    if (condition.field === field) found = condition
  })
  return found
}

export function removeConditionsByField(nodes: FilterNode[] | null | undefined, field: string): FilterNode[] {
  const result: FilterNode[] = []
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node || typeof node !== 'object') continue
    if (isFilterGroup(node)) {
      const children = removeConditionsByField(node.children, field)
      if (children.length) result.push({ ...node, children })
    } else if (node.field !== field) {
      result.push(node)
    }
  }
  return result
}

export function pruneEmptyGroups(nodes: FilterNode[] | null | undefined): FilterNode[] {
  const result: FilterNode[] = []
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node || typeof node !== 'object') continue
    if (isFilterGroup(node)) {
      const children = pruneEmptyGroups(node.children)
      if (children.length) result.push({ ...node, children })
    } else {
      result.push(node)
    }
  }
  return result
}

function needsValue(operator: string): boolean {
  return !['IS NULL', 'IS NOT NULL'].includes(operator)
}

export function collectInvalidConditions(nodes: FilterNode[] | null | undefined): FilterCondition[] {
  const invalid: FilterCondition[] = []
  walkConditions(nodes, (condition) => {
    if (!condition.field) {
      invalid.push(condition)
      return
    }
    if (needsValue(condition.operator) && condition.value === '') invalid.push(condition)
  })
  return invalid
}

function normalizeConditionValue(condition: FilterCondition): FilterCondition {
  if (condition.operator === 'BETWEEN' && typeof condition.value === 'string') {
    const [start, end] = condition.value.split(/[,~]/).map((value) => value.trim())
    return { ...condition, value: [start ?? null, end ?? null] }
  }
  return { ...condition }
}

export function serializeFilterTree(nodes: FilterNode[] | null | undefined): FilterNode[] {
  const result: FilterNode[] = []
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node || typeof node !== 'object') continue
    if (isFilterGroup(node)) {
      const children = serializeFilterTree(node.children)
      if (children.length) result.push({ ...node, children })
    } else if (node.field && node.operator) {
      result.push(normalizeConditionValue(node))
    }
  }
  return result
}

export interface FilterExpressionLabels {
  andText: string
  orText: string
  describe: (_condition: FilterCondition) => string
}

export function formatFilterTreeExpression(
  nodes: FilterNode[] | null | undefined,
  labels: FilterExpressionLabels
): string {
  let expression = ''
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node || typeof node !== 'object') continue
    let part: string
    if (isFilterGroup(node)) {
      // 组内多条件时内部已按左结合加括号，直接作为整体参与外层组合
      const inner = formatFilterTreeExpression(node.children, labels)
      if (!inner) continue
      part = inner
    } else {
      if (!node.field) continue
      part = labels.describe(node)
    }
    if (!expression) expression = part
    else expression = `(${expression} ${node.connector === 'OR' ? labels.orText : labels.andText} ${part})`
  }
  return expression
}
