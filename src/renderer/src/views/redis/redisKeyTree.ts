export interface RedisTreeItem {
  key: string
  type?: string
}

export interface RedisKeyTreeRow {
  id: string
  label: string
  depth: number
  folder: boolean
  key: string
  type: string
}

const SEGMENT_SEPARATOR = /[:/]+/

export function splitRedisKeySegments(key: string): string[] {
  const raw = String(key ?? '')
  const segments = raw.split(SEGMENT_SEPARATOR).filter(Boolean)
  return segments.length ? segments : [raw]
}

interface TreeNode {
  segment: string
  path: string
  children: Map<string, TreeNode>
  key: string
  type: string
}

function createNode(segment: string, path: string): TreeNode {
  return { segment, path, children: new Map(), key: '', type: '' }
}

/** 按 `:` 与 `/` 拆分键命名空间；缺省全部展开，折叠由调用方通过 id 集合传入 */
export function buildRedisKeyTree(items): RedisKeyTreeRow[] {
  const root = createNode('', '')
  for (const item of Array.isArray(items) ? items : []) {
    const key = String(item?.key ?? '')
    if (!key) continue
    let node = root
    let path = ''
    for (const segment of splitRedisKeySegments(key)) {
      path = path ? `${path}:${segment}` : segment
      let child = node.children.get(segment)
      if (!child) {
        child = createNode(segment, path)
        node.children.set(segment, child)
      }
      node = child
    }
    if (!node.key) {
      node.key = key
      node.type = String(item?.type ?? '')
    }
  }
  return toRows(root, 0)
}

function compareNodes(a: TreeNode, b: TreeNode): number {
  const aFolder = a.children.size ? 0 : 1
  const bFolder = b.children.size ? 0 : 1
  if (aFolder !== bFolder) return aFolder - bFolder
  return a.segment.localeCompare(b.segment, undefined, { numeric: true, sensitivity: 'base' })
}

function toRows(node: TreeNode, depth: number): RedisKeyTreeRow[] {
  const rows: RedisKeyTreeRow[] = []
  for (const child of [...node.children.values()].sort(compareNodes)) {
    const folder = child.children.size > 0
    if (!folder) {
      rows.push({ id: child.path, label: child.segment, depth, folder: false, key: child.key, type: child.type })
      continue
    }
    rows.push({ id: child.path, label: child.segment, depth, folder: true, key: '', type: '' })
    // 键名恰好等于文件夹路径时（如同时存在 user 与 user:1），自身键作为第一个子项保留可达
    if (child.key) {
      rows.push({
        id: `\u0000${child.key}`,
        label: child.key,
        depth: depth + 1,
        folder: false,
        key: child.key,
        type: child.type
      })
    }
    rows.push(...toRows(child, depth + 1))
  }
  return rows
}

export function flattenRedisKeyTree(rows: RedisKeyTreeRow[], collapsedIds): RedisKeyTreeRow[] {
  const list = Array.isArray(rows) ? rows : []
  const collapsed = new Set(collapsedIds || [])
  if (!collapsed.size) return [...list]
  const visible: RedisKeyTreeRow[] = []
  let hiddenBelow = -1
  for (const row of list) {
    if (row.depth <= hiddenBelow) hiddenBelow = -1
    if (hiddenBelow >= 0) continue
    visible.push(row)
    if (row.folder && collapsed.has(row.id)) hiddenBelow = row.depth
  }
  return visible
}
