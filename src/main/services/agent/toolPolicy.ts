import path from 'node:path'
import { createHash } from 'node:crypto'
import { isWriteSqlStatement } from '../../../shared/sqlStatements'
import { isRedisReadCommand, splitRedisCommandLine } from '../../../shared/redisClient'
import { getRunCommandAutoInstallPackage } from '../../../shared/runCommand'
import { getToolMetadata } from '../../../shared/toolMetadata'
import { parseMcpToolName } from '../../../shared/mcp'

const FILE_METADATA = getToolMetadata('file-ops')
const FILE_ACTION_LEVELS = FILE_METADATA?.actionLevels || {}
const FILE_ACTION_LABELS = FILE_METADATA?.actionLabels || {}
const FILE_WRITE_ACTIONS = new Set(
  Object.entries(FILE_ACTION_LEVELS)
    .filter(([, level]) => level === 'write')
    .map(([action]) => action)
)
const FILE_DESTRUCTIVE_ACTIONS = new Set(
  Object.entries(FILE_ACTION_LEVELS)
    .filter(([, level]) => level === 'destructive')
    .map(([action]) => action)
)
const MEMORY_METADATA = getToolMetadata('memory')
const GIT_WORKTREE_METADATA = getToolMetadata('git-worktree')
const GIT_WORKBENCH_METADATA = getToolMetadata('git-workbench')
const WORKFLOW_METADATA = getToolMetadata('workflow')
const NETWORK_DIAGNOSTICS_METADATA = getToolMetadata('network-diagnostics')
const CODE_EXEC_METADATA = getToolMetadata('code-exec')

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

function approvalPath(value, workspacePath) {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (!raw) return ''
  const base = typeof workspacePath === 'string' ? workspacePath.trim() : ''
  if (base && !path.isAbsolute(raw)) return path.normalize(path.resolve(base, raw))
  return path.normalize(raw)
}

function fileApprovalTarget(args, workspacePath) {
  const parts: any[] = []
  for (const value of [args?.path, args?.destination]) {
    const resolved = approvalPath(value, workspacePath)
    if (resolved) parts.push(resolved)
  }
  return parts.join('|')
}

export function classifyToolRisk(name, args: any = {}, context: any = {}) {
  const tool = typeof name === 'string' ? name : ''
  const action = typeof args?.action === 'string' ? args.action : ''

  if (tool.startsWith('mcp__')) {
    // 远程 MCP 服务自报的 readOnlyHint 不可信，所有 MCP 工具一律按破坏性操作审批
    const parsed = parseMcpToolName(tool)
    const server = parsed?.server || 'invalid'
    const toolName = parsed?.tool || tool.slice(5) || 'invalid'
    return buildResult(
      'destructive',
      `mcp:${server}:${toolName}`,
      `调用 MCP 工具 ${server}/${toolName}（按破坏性操作处理）`
    )
  }

  if (tool === 'file-ops') {
    const fileScope = fileApprovalTarget(args, context?.workspacePath)
    const scopedKey = (act) => (fileScope ? `file-ops:${act}:${fingerprint(fileScope)}` : `file-ops:${act}`)
    if (FILE_DESTRUCTIVE_ACTIONS.has(action)) {
      return buildResult('destructive', scopedKey(action), FILE_ACTION_LABELS[action], { action })
    }
    if (FILE_WRITE_ACTIONS.has(action)) {
      return buildResult('write', scopedKey(action), FILE_ACTION_LABELS[action], { action })
    }
    const label = FILE_ACTION_LABELS[action] || FILE_ACTION_LABELS[action === '' ? 'list' : 'stat']
    return buildResult('read', `file-ops:${action || 'list'}`, label, { action })
  }

  if (tool === 'memory') {
    const level = MEMORY_METADATA?.actionLevels?.[action] || 'read'
    if (level === 'destructive') {
      return buildResult('destructive', 'memory:clear', '清空记忆', { action })
    }
    if (level === 'write') {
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
    const level = GIT_WORKTREE_METADATA?.actionLevels?.[action] || 'read'
    if (level === 'write') return buildResult('write', 'git-worktree:create', '创建 Git worktree', { action })
    if (level === 'destructive') {
      return buildResult('destructive', 'git-worktree:remove', '移除 Git worktree', { action })
    }
    return buildResult('read', 'git-worktree:list', '列出 Git worktree', { action })
  }

  if (tool === 'git-workbench') {
    const resolved = action || 'status'
    const level = GIT_WORKBENCH_METADATA?.actionLevels?.[resolved] || 'read'
    const label = GIT_WORKBENCH_METADATA?.actionLabels?.[resolved] || `Git ${resolved}`
    const target = [describeTarget(args), typeof args?.branch === 'string' ? args.branch.trim() : '']
      .filter(Boolean)
      .join(' ')
    if (level === 'read') {
      return buildResult('read', `git-workbench:${resolved}`, label, { action: resolved })
    }
    const scope = [resolved, target, typeof args?.message === 'string' ? args.message.trim() : '']
      .filter(Boolean)
      .join('\n')
    return buildResult(level, `git-workbench:${resolved}:${fingerprint(scope)}`, `${label} ${target}`.trim(), {
      action: resolved
    })
  }

  if (tool === 'workflow') {
    const resolved = action || 'list'
    const level = WORKFLOW_METADATA?.actionLevels?.[resolved] || 'read'
    const label = WORKFLOW_METADATA?.actionLabels?.[resolved] || `工作流 ${resolved}`
    if (level === 'read') {
      return buildResult('read', `workflow:${resolved}`, label, { action: resolved })
    }
    const target =
      typeof args?.workflow_id === 'string'
        ? args.workflow_id.trim()
        : typeof args?.id === 'string'
          ? args.id.trim()
          : typeof args?.run_id === 'string'
            ? args.run_id.trim()
            : ''
    const payloadName =
      args?.workflow && typeof args.workflow === 'object' && typeof args.workflow.name === 'string'
        ? args.workflow.name.trim()
        : ''
    const scope = [resolved, target, payloadName].filter(Boolean).join('\n')
    return buildResult(
      level,
      `workflow:${resolved}:${fingerprint(scope)}`,
      `${label}${target ? ` ${target}` : ''}`.trim(),
      {
        action: resolved
      }
    )
  }

  if (tool === 'network-diagnostics') {
    const resolved = action || 'dns'
    const label = NETWORK_DIAGNOSTICS_METADATA?.actionLabels?.[resolved] || `网络诊断 ${resolved}`
    const target =
      resolved === 'headers'
        ? String(args?.url || '').trim()
        : resolved === 'port'
          ? [args?.host, args?.port].filter((value) => value !== undefined && value !== '').join(':')
          : [args?.host, args?.type].filter(Boolean).join(' ')
    return buildResult('read', `network-diagnostics:${resolved}`, `${label} ${target}`.trim(), { action: resolved })
  }

  if (tool === 'code-exec') {
    return buildResult(
      CODE_EXEC_METADATA?.risk === 'destructive' ? 'destructive' : 'write',
      'code-exec:*',
      '执行用户代码（沙箱）'
    )
  }

  if (tool === 'run-command') {
    const commandLine = [args?.command, ...(Array.isArray(args?.args) ? args.args : [])]
      .filter((part) => typeof part === 'string' && part.trim())
      .join(' ')
    const commandName = typeof args?.command === 'string' ? args.command.trim().toLowerCase() : ''
    const autoInstallNote =
      commandName === 'npx'
        ? '（缺失的 npm 包会自动获取）'
        : getRunCommandAutoInstallPackage(commandName)
          ? '（缺失时会通过 npx 自动安装）'
          : ''
    return buildResult(
      'destructive',
      `run-command:${fingerprint(commandLine)}`,
      `运行命令 ${commandLine}`.trim() + autoInstallNote,
      { action: 'run' }
    )
  }

  if (tool === 'http-request') {
    const method = typeof args?.method === 'string' && args.method.trim() ? args.method.trim().toUpperCase() : 'GET'
    const safeMethod = method === 'GET' || method === 'HEAD' || method === 'OPTIONS'
    const write = action === 'send' && !safeMethod
    const target = [method, describeTarget(args)].filter(Boolean).join(' ')
    const key =
      action === 'send'
        ? `http-request:send:${method}:${fingerprint(target)}`
        : `http-request:${action || 'list_collections'}`
    return buildResult(write ? 'write' : 'read', key, `发送 HTTP 请求 ${target}`.trim(), { action })
  }

  if (tool === 'redis') {
    if (action === 'command') {
      const commandLine = typeof args?.command === 'string' ? args.command.trim() : ''
      const parsed = splitRedisCommandLine(commandLine)
      const write = parsed.length > 0 && !isRedisReadCommand(parsed)
      const connectionName = typeof args?.connection_name === 'string' ? args.connection_name.trim() : ''
      return buildResult(
        write ? 'write' : 'read',
        `redis:command:${fingerprint(`${connectionName}\n${Number(args?.db) || 0}\n${commandLine}`)}`,
        `执行 Redis 命令 ${commandLine}`.trim(),
        { action }
      )
    }
    const label =
      action === 'scan'
        ? `扫描 Redis 键 ${describeTarget({ pattern: args?.pattern, url: '' }) || ''}`.trim()
        : action === 'get'
          ? `读取 Redis 键 ${String(args?.key || '').trim()}`.trim()
          : `查看 Redis ${action || 'connections'}`
    return buildResult('read', `redis:${action || 'connections'}`, label, { action })
  }

  if (tool === 'db-query') {
    const scope = [action, args?.database, describeTarget(args)].filter(Boolean).join(' ')
    const sql = typeof args?.sql === 'string' ? args.sql : ''
    const connectionName =
      typeof args?.connection_name === 'string'
        ? args.connection_name.trim()
        : typeof args?.connection === 'string'
          ? args.connection.trim()
          : ''
    const database = typeof args?.database === 'string' ? args.database.trim() : ''
    const write = action === 'execute' && isWriteSqlStatement(sql)
    const key =
      action === 'execute'
        ? `db-query:execute:${fingerprint(`${connectionName}\n${database}\n${sql}`)}`
        : `db-query:${action || 'list'}`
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

  const metadata = getToolMetadata(tool)
  if (metadata?.risk === 'read') {
    return buildResult('read', `${tool}:*`, metadata.summary || `调用 ${tool}`)
  }
  if (metadata?.risk === 'write' || metadata?.risk === 'destructive') {
    return buildResult(metadata.risk, `${tool}:*`, metadata.summary || `调用 ${tool}`)
  }

  return buildResult('write', `${tool || 'unknown'}:*`, `调用未登记工具 ${tool || 'unknown'}`)
}

export function needsApproval(level) {
  return level === 'write' || level === 'destructive'
}

const FILE_SCOPE_ACTIONS = new Set([...FILE_WRITE_ACTIONS, ...FILE_DESTRUCTIVE_ACTIONS])

function scopeKey(value) {
  const normalized = path.normalize(String(value).trim())
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized
}

export function toolWriteScope(name, args: any = {}, options: any = {}) {
  const level = classifyToolRisk(name, args).level
  const workspacePath =
    typeof options?.workspacePath === 'string' && options.workspacePath.trim() ? options.workspacePath.trim() : ''

  const resolvePath = (value) => {
    let target = String(value).trim()
    if (target && workspacePath && !path.isAbsolute(target)) target = path.resolve(workspacePath, target)
    return scopeKey(target)
  }

  if (name === 'file-ops' && FILE_SCOPE_ACTIONS.has(args?.action)) {
    const keys: any[] = []
    for (const value of [args?.path, args?.destination]) {
      if (typeof value === 'string' && value.trim()) keys.push(`file:${resolvePath(value)}`)
    }
    if (keys.length > 0) return { level, keys: [...new Set(keys)], wildcard: false }
  }

  if (level === 'read') {
    const candidates = Array.isArray(args?.paths) ? args.paths : [args?.path]
    const keys = candidates
      .filter((value) => typeof value === 'string' && value.trim())
      .map((value) => `file:${resolvePath(value)}`)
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
