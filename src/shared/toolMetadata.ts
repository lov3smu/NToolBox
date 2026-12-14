export type ToolRiskLevel = 'read' | 'write' | 'destructive'

export interface ToolMetadata {
  readonly name: string
  readonly local: boolean
  readonly preview: boolean
  readonly mcp: boolean
  readonly risk: ToolRiskLevel | 'dynamic'
  readonly scope: 'file' | 'wildcard'
  readonly summary?: string
  readonly actionLevels?: Readonly<Record<string, ToolRiskLevel>>
  readonly actionLabels?: Readonly<Record<string, string>>
}

// 内置工具的声明式元数据：审批风险、纯本地兼容性、预览能力与 MCP 暴露均以此为准
export const TOOL_METADATA: Readonly<Record<string, ToolMetadata>> = Object.freeze({
  'db-connect': Object.freeze({
    name: 'db-connect',
    local: false,
    preview: false,
    mcp: false,
    risk: 'read',
    scope: 'wildcard'
  }),
  'db-query': Object.freeze({
    name: 'db-query',
    local: false,
    preview: false,
    mcp: true,
    risk: 'dynamic',
    scope: 'wildcard'
  }),
  'db-schema': Object.freeze({
    name: 'db-schema',
    local: false,
    preview: false,
    mcp: true,
    risk: 'read',
    scope: 'wildcard'
  }),
  'sql-script': Object.freeze({
    name: 'sql-script',
    local: false,
    preview: false,
    mcp: false,
    risk: 'write',
    scope: 'wildcard',
    summary: '生成文件（sql-script）'
  }),
  redis: Object.freeze({ name: 'redis', local: false, preview: false, mcp: false, risk: 'dynamic', scope: 'wildcard' }),
  'http-request': Object.freeze({
    name: 'http-request',
    local: false,
    preview: false,
    mcp: false,
    risk: 'dynamic',
    scope: 'wildcard'
  }),
  'web-fetch': Object.freeze({
    name: 'web-fetch',
    local: false,
    preview: false,
    mcp: true,
    risk: 'read',
    scope: 'wildcard'
  }),
  'web-search': Object.freeze({
    name: 'web-search',
    local: false,
    preview: false,
    mcp: true,
    risk: 'read',
    scope: 'wildcard'
  }),
  'run-command': Object.freeze({
    name: 'run-command',
    local: false,
    preview: false,
    mcp: false,
    risk: 'destructive',
    scope: 'wildcard'
  }),
  'code-exec': Object.freeze({
    name: 'code-exec',
    local: false,
    preview: false,
    mcp: false,
    risk: 'destructive',
    scope: 'wildcard'
  }),
  subagent: Object.freeze({
    name: 'subagent',
    local: false,
    preview: false,
    mcp: false,
    risk: 'read',
    scope: 'wildcard'
  }),
  cron: Object.freeze({ name: 'cron', local: false, preview: false, mcp: true, risk: 'read', scope: 'wildcard' }),
  excel: Object.freeze({
    name: 'excel',
    local: true,
    preview: false,
    mcp: false,
    risk: 'write',
    scope: 'wildcard',
    summary: '生成文件（excel）'
  }),
  'file-ops': Object.freeze({
    name: 'file-ops',
    local: true,
    preview: true,
    mcp: false,
    risk: 'dynamic',
    scope: 'file',
    actionLevels: Object.freeze({
      write: 'write',
      append: 'write',
      edit: 'write',
      mkdir: 'write',
      copy: 'write',
      move: 'destructive',
      delete: 'destructive',
      list: 'read',
      read: 'read',
      search: 'read',
      stat: 'read',
      map: 'read'
    }),
    actionLabels: Object.freeze({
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
    })
  }),
  'git-worktree': Object.freeze({
    name: 'git-worktree',
    local: true,
    preview: false,
    mcp: false,
    risk: 'dynamic',
    scope: 'wildcard',
    actionLevels: Object.freeze({ create: 'write', remove: 'destructive', list: 'read' })
  }),
  'git-workbench': Object.freeze({
    name: 'git-workbench',
    local: true,
    preview: false,
    mcp: true,
    risk: 'dynamic',
    scope: 'wildcard',
    actionLevels: Object.freeze({
      status: 'read',
      diff: 'read',
      stage: 'write',
      unstage: 'write',
      commit: 'write',
      branches: 'read',
      'create-branch': 'write',
      checkout: 'write',
      log: 'read',
      show: 'read',
      'generate-message': 'read'
    }),
    actionLabels: Object.freeze({
      status: '查看 Git 状态',
      diff: '查看 Git 差异',
      stage: '暂存 Git 文件',
      unstage: '取消暂存 Git 文件',
      commit: '创建 Git 提交',
      branches: '查看 Git 分支',
      'create-branch': '创建并切换 Git 分支',
      checkout: '切换 Git 分支',
      log: '查看 Git 提交历史',
      show: '查看 Git 提交详情',
      'generate-message': '生成 Git 提交信息'
    })
  }),
  workflow: Object.freeze({
    name: 'workflow',
    local: false,
    preview: false,
    mcp: true,
    risk: 'dynamic',
    scope: 'wildcard',
    actionLevels: Object.freeze({
      list: 'read',
      save: 'write',
      run: 'write',
      runs: 'read',
      get: 'read',
      delete: 'destructive',
      cancel: 'write'
    }),
    actionLabels: Object.freeze({
      list: '查看工作流列表',
      save: '保存工作流',
      run: '运行工作流',
      runs: '查看工作流运行记录',
      get: '查看工作流运行详情',
      delete: '删除工作流',
      cancel: '取消工作流运行'
    })
  }),
  'knowledge-search': Object.freeze({
    name: 'knowledge-search',
    local: true,
    preview: false,
    mcp: true,
    risk: 'read',
    scope: 'wildcard'
  }),
  'network-diagnostics': Object.freeze({
    name: 'network-diagnostics',
    local: false,
    preview: false,
    mcp: true,
    risk: 'read',
    scope: 'wildcard',
    actionLabels: Object.freeze({
      dns: 'DNS 记录查询',
      port: '远程端口探测',
      headers: 'HTTP 响应头检查'
    })
  }),
  memory: Object.freeze({
    name: 'memory',
    local: true,
    preview: false,
    mcp: false,
    risk: 'dynamic',
    scope: 'wildcard',
    actionLevels: Object.freeze({ add: 'write', update: 'write', remove: 'write', clear: 'destructive' })
  }),
  password: Object.freeze({
    name: 'password',
    local: true,
    preview: false,
    mcp: true,
    risk: 'read',
    scope: 'wildcard'
  }),
  ppt: Object.freeze({
    name: 'ppt',
    local: true,
    preview: false,
    mcp: false,
    risk: 'write',
    scope: 'wildcard',
    summary: '生成文件（ppt）'
  }),
  'result-read': Object.freeze({
    name: 'result-read',
    local: true,
    preview: false,
    mcp: false,
    risk: 'read',
    scope: 'wildcard'
  }),
  timestamp: Object.freeze({
    name: 'timestamp',
    local: true,
    preview: false,
    mcp: true,
    risk: 'read',
    scope: 'wildcard'
  }),
  'tool-search': Object.freeze({
    name: 'tool-search',
    local: true,
    preview: false,
    mcp: true,
    risk: 'read',
    scope: 'wildcard'
  }),
  toolbox: Object.freeze({ name: 'toolbox', local: true, preview: false, mcp: true, risk: 'read', scope: 'wildcard' }),
  word: Object.freeze({
    name: 'word',
    local: true,
    preview: false,
    mcp: false,
    risk: 'write',
    scope: 'wildcard',
    summary: '生成文件（word）'
  })
})

export const TOOL_METADATA_LIST: readonly ToolMetadata[] = Object.freeze(Object.values(TOOL_METADATA))

export function getToolMetadata(name = undefined): ToolMetadata | null {
  const key = typeof name === 'string' ? name.trim() : ''
  if (!key || !Object.hasOwn(TOOL_METADATA, key)) return null
  return TOOL_METADATA[key]
}

export function isToolPreviewable(name = undefined) {
  return getToolMetadata(name)?.preview === true
}

export function isToolLocalCompatible(name = undefined) {
  return getToolMetadata(name)?.local === true
}

export function isToolMcpExposed(name = undefined) {
  return getToolMetadata(name)?.mcp === true
}
