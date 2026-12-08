import path from 'node:path'
import { createHash } from 'node:crypto'
import { isWriteSqlStatement } from '../../../shared/sqlStatements'

const FILE_WRITE_ACTIONS = new Set(['write', 'append', 'edit', 'mkdir', 'copy'])
const FILE_DESTRUCTIVE_ACTIONS = new Set(['delete', 'move'])
const MEMORY_WRITE_ACTIONS = new Set(['add', 'update', 'remove'])

const FILE_ACTION_LABELS = {
  write: '写入文件',
  append: '追加文件',
  edit: '精确替换文件内容',
  mkdir: '创建目录',
  copy: '复制文件',
  delete: '删除文件或目录',
  move: '移动或覆盖文件',
  list: '列出目录',
  read: '读取文件',
  search: '搜索文件',
  stat: '读取文件属性',
  map: '查看本次会话已读文件'
}

const PASSIVE_WRITE_TOOLS = new Set(['sql-script'])

export const RISK_LABELS = Object.freeze({
  read: '只读',
  write: '写入',
  destructive: '破坏性操作'
})

function describeTarget(args) {
  const candidates = [args?.path, args?.destination, args?.url, args?.pattern]
  const first = candidates.find((value) => typeof value === 'string' && value.trim())
  return first ? first.trim() : ''
}

function buildResult(level, key, summary, extra: any = {}) {
  return { level, key, summary, ...extra }
}

function fingerprint(value) {
  return createHash('sha1')
    .update(String(value ?? ''))
    .digest('hex')
    .slice(0, 12)
}

export function classifyToolRisk(name, args: any = {}) {
  const tool = typeof name === 'string' ? name : ''
  const action = typeof args?.action === 'string' ? args.action : ''

  if (tool.startsWith('mcp__')) {
    const rest = tool.slice(5)
    const separator = rest.indexOf('__')
    const server = separator > 0 ? rest.slice(0, separator) : rest
    const toolName = separator > 0 ? rest.slice(separator + 2) : tool
    return buildResult('write', `mcp:${server}:${toolName}`, `调用 MCP 工具 ${server}/${toolName}`)
  }

  if (tool === 'file-ops') {
    if (FILE_DESTRUCTIVE_ACTIONS.has(action)) {
      return buildResult('destructive', `file-ops:${action}`, FILE_ACTION_LABELS[action], { action })
    }
    if (FILE_WRITE_ACTIONS.has(action)) {
      return buildResult('write', `file-ops:${action}`, FILE_ACTION_LABELS[action], { action })
    }
    const label = FILE_ACTION_LABELS[action] || FILE_ACTION_LABELS[action === '' ? 'list' : 'stat']
    return buildResult('read', `file-ops:${action || 'list'}`, label, { action })
  }

  if (tool === 'memory') {
    if (action === 'clear') {
      return buildResult('destructive', 'memory:clear', '清空记忆', { action })
    }
    if (MEMORY_WRITE_ACTIONS.has(action)) {
      return buildResult('write', `memory:${action}`, `修改记忆（${action}）`, { action })
    }
    return buildResult('read', `memory:${action || 'list'}`, '查看记忆', { action })
  }

  if (tool === 'web-fetch') {
    return buildResult('read', 'web-fetch:*', `访问网页 ${describeTarget(args)}`.trim())
  }

  if (tool === 'web-search') {
    return buildResult('read', 'web-search:*', `联网搜索 ${String(args?.query || '').trim()}`.trim())
  }

  if (tool === 'git-worktree') {
    if (action === 'create') return buildResult('write', 'git-worktree:create', '创建 Git worktree', { action })
    if (action === 'remove') return buildResult('destructive', 'git-worktree:remove', '移除 Git worktree', { action })
    return buildResult('read', 'git-worktree:list', '列出 Git worktree', { action })
  }

  if (tool === 'code-exec') {
    return buildResult('destructive', 'code-exec:*', '执行用户代码（沙箱）')
  }

  if (tool === 'run-command') {
    const commandLine = [args?.command, ...(Array.isArray(args?.args) ? args.args : [])]
      .filter((part) => typeof part === 'string' && part.trim())
      .join(' ')
    return buildResult('destructive', `run-command:${fingerprint(commandLine)}`, `运行命令 ${commandLine}`.trim(), {
      action: 'run'
    })
  }

  if (tool === 'db-query') {
    const scope = [action, args?.database, describeTarget(args)].filter(Boolean).join(' ')
    const sql = typeof args?.sql === 'string' ? args.sql : ''
    const write = action === 'execute' && isWriteSqlStatement(sql)
    const key = action === 'execute' ? `db-query:execute:${fingerprint(sql)}` : `db-query:${action || 'list'}`
    return buildResult(write ? 'write' : 'read', key, `查询数据库 ${scope}`.trim(), { action })
  }

  if (tool === 'sql-script' && action === 'template') {
    const templateAction =
      typeof args?.template_action === 'string' && args.template_action ? args.template_action : 'list'
    if (templateAction === 'learn') {
      return buildResult('write', 'sql-script:template:learn', '学习 SQL 模板（写入模板库）', { action })
    }
    const summary = templateAction === 'generate' ? '按模板生成 SQL' : '查看 SQL 模板'
    return buildResult('read', `sql-script:template:${templateAction}`, summary, { action })
  }

  if (PASSIVE_WRITE_TOOLS.has(tool)) {
    return buildResult('write', `${tool}:*`, `生成文件（${tool}）`)
  }

  const known =
    tool === 'db-connect' ||
    tool === 'db-schema' ||
    tool === 'knowledge-search' ||
    tool === 'result-read' ||
    tool === 'subagent' ||
    tool === 'timestamp' ||
    tool === 'cron' ||
    tool === 'password' ||
    tool === 'tool-search' ||
    tool === 'toolbox'

  if (known) {
    return buildResult('read', `${tool}:*`, `调用 ${tool}`)
  }

  return buildResult('write', `${tool || 'unknown'}:*`, `调用未登记工具 ${tool || 'unknown'}`)
}

export function needsApproval(level) {
  return level === 'write' || level === 'destructive'
}

const FILE_SCOPE_ACTIONS = new Set(['write', 'append', 'edit', 'mkdir', 'copy', 'move', 'delete'])

function scopeKey(value) {
  const normalized = path.normalize(String(value).trim())
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized
}

export function toolWriteScope(name, args: any = {}) {
  const level = classifyToolRisk(name, args).level

  if (name === 'file-ops' && FILE_SCOPE_ACTIONS.has(args?.action)) {
    const keys: any[] = []
    for (const value of [args?.path, args?.destination]) {
      if (typeof value === 'string' && value.trim()) keys.push(`file:${scopeKey(value)}`)
    }
    if (keys.length > 0) return { level, keys: [...new Set(keys)], wildcard: false }
  }

  if (level === 'read') {
    const candidates = Array.isArray(args?.paths) ? args.paths : [args?.path]
    const keys = candidates
      .filter((value) => typeof value === 'string' && value.trim())
      .map((value) => `file:${scopeKey(value)}`)
    return { level, keys: [...new Set(keys)], wildcard: false }
  }

  return { level, keys: ['*'], wildcard: true }
}

export function summarizeToolArgs(name, args: any = {}) {
  if (!args || typeof args !== 'object') return ''
  if (name === 'run-command') {
    return [args.command, ...(Array.isArray(args.args) ? args.args : [])]
      .filter((part) => typeof part === 'string' && part.trim())
      .join(' ')
  }
  if (name === 'file-ops' && Array.isArray(args.paths) && args.paths.length > 0) {
    const action = typeof args.action === 'string' ? args.action : ''
    const shown = args.paths.slice(0, 3).join('、')
    const more = args.paths.length > 3 ? ' 等' : ''
    return `${action ? `${action} · ` : ''}${args.paths.length} 个文件：${shown}${more}`
  }
  const path = describeTarget(args)
  const action = typeof args.action === 'string' ? args.action : ''
  const parts: any[] = []
  if (action) parts.push(action)
  if (path) parts.push(path)
  if (typeof args.database === 'string' && args.database) parts.push(`库 ${args.database}`)
  if (typeof args.table_name === 'string' && args.table_name) parts.push(`表 ${args.table_name}`)
  return parts.join(' · ') || name
}
