export const MCP_SERVER_PROTOCOL_VERSION = '2025-03-26'
export const MCP_SERVER_DEFAULT_PORT = 39217
export const MCP_SERVER_MIN_PORT = 1024
export const MCP_SERVER_MAX_PORT = 65535
export const MCP_SERVER_RATE_LIMIT_DEFAULT = 60
export const MCP_SERVER_RATE_LIMIT_MAX = 600
export const MCP_SERVER_MAX_CUSTOM_TOOLS = 50

const DB_QUERY_PARAMETERS = {
  type: 'object',
  properties: {
    action: {
      type: 'string',
      enum: ['list_databases', 'list_tables', 'execute'],
      description: '查看数据库 → list_databases；查看表 → list_tables；执行只读 SQL → execute'
    },
    connection_name: { type: 'string', description: '已保存的数据库连接名称' },
    database: { type: 'string', description: '数据库名；execute 时切换到此库' },
    sql: { type: 'string', description: '只读 SQL，仅允许 SELECT/SHOW/DESCRIBE/EXPLAIN' },
    params: { type: 'array', description: 'SQL 参数，可选' },
    limit: { type: 'integer', minimum: 1, maximum: 200, default: 100, description: '返回行数上限' }
  },
  required: ['action', 'connection_name'],
  additionalProperties: false
}

const DB_SCHEMA_PARAMETERS = {
  type: 'object',
  properties: {
    action: {
      type: 'string',
      enum: ['describe', 'show_create', 'show_indexes', 'show_columns'],
      description: '表结构 → describe；建表语句 → show_create；索引 → show_indexes；字段详情 → show_columns'
    },
    connection_name: { type: 'string', description: '已保存的数据库连接名称' },
    database: { type: 'string', description: '数据库名；不传时使用连接当前数据库' },
    table_name: { type: 'string', description: '表名' }
  },
  required: ['action', 'connection_name', 'table_name'],
  additionalProperties: false
}

export const MCP_SERVER_TOOL_DEFINITIONS = Object.freeze([
  {
    name: 'ntb_toolbox',
    skill: 'toolbox',
    description:
      '调用 NToolBox 工具箱的精确计算能力：编码/解码、文本转换、正则测试、文本对比、模板查询、JSON 格式化、YAML 校验、JWT 解析/校验、Hash/HMAC、UUID/ULID、颜色转换与 CSS 片段生成。',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['codec', 'text', 'regex', 'diff', 'template', 'json', 'yaml', 'jwt', 'hash', 'uuid', 'color', 'css'],
          description: '要调用的工具能力'
        },
        text: { type: 'string', description: 'codec/text/regex/hash 操作的输入文本' },
        mode: { type: 'string', enum: ['base64', 'url', 'html', 'unicode', 'hex', 'json'] },
        direction: { type: 'string', enum: ['encode', 'decode'] },
        operation: {
          type: 'string',
          enum: [
            'upper',
            'lower',
            'title',
            'sentence',
            'trim-lines',
            'remove-empty-lines',
            'dedupe-lines',
            'sort-lines',
            'sort-lines-desc',
            'reverse-lines',
            'number-lines',
            'collapse-spaces',
            'remove-whitespace'
          ]
        },
        pattern: { type: 'string', description: '正则表达式' },
        flags: { type: 'string', description: '正则修饰符，如 i、m、s、u' },
        left: { type: 'string', description: 'diff 左侧文本' },
        right: { type: 'string', description: 'diff 右侧文本' },
        ignore_case: { type: 'boolean', default: false },
        ignore_whitespace: { type: 'boolean', default: false },
        query: { type: 'string', description: 'template 查询关键字' },
        json_string: { type: 'string', description: '要格式化/校验的 JSON 字符串' },
        indent: { type: 'integer', minimum: 0, maximum: 10, default: 2 },
        yaml_string: { type: 'string', description: '要校验的 YAML 字符串' },
        template_id: { type: 'string', description: '模板 id，省略时列出模板' },
        limit: { type: 'integer', minimum: 1, maximum: 500, default: 100 },
        token: { type: 'string', description: 'jwt 要解析的 JWT Token' },
        secret: { type: 'string', description: 'jwt 的 HS* 校验密钥或 hash 的 HMAC 密钥' },
        algorithm: { type: 'string', enum: ['sha1', 'sha256', 'sha384', 'sha512'], default: 'sha256' },
        output: { type: 'string', enum: ['hex', 'base64'], default: 'hex' },
        format: { type: 'string', enum: ['uuid', 'ulid'], default: 'uuid' },
        count: { type: 'integer', minimum: 1, maximum: 50, default: 1 },
        uppercase: { type: 'boolean', default: false },
        color: { type: 'string', description: 'color/阴影/毛玻璃颜色值' },
        color_a: { type: 'string', description: 'css 渐变起始色' },
        color_b: { type: 'string', description: 'css 渐变结束色' },
        css_kind: { type: 'string', enum: ['gradient', 'shadow', 'glass', 'radius'], default: 'gradient' },
        angle: { type: 'number', minimum: 0, maximum: 360, default: 135 },
        x: { type: 'number', minimum: -100, maximum: 100, default: 0 },
        y: { type: 'number', minimum: -100, maximum: 100, default: 8 },
        blur: { type: 'number', minimum: 0, maximum: 200, default: 24 },
        spread: { type: 'number', minimum: -100, maximum: 100, default: 0 },
        inset: { type: 'boolean', default: false },
        glass_opacity: { type: 'number', minimum: 0, maximum: 100, default: 14 },
        border_opacity: { type: 'number', minimum: 0, maximum: 1, default: 0.24 },
        radius: { type: 'number', minimum: 0, maximum: 200, default: 12 }
      },
      required: ['action'],
      additionalProperties: false
    }
  },
  {
    name: 'ntb_timestamp',
    skill: 'timestamp',
    description: 'Unix 时间戳与日期时间互转，支持秒/毫秒与指定时区。',
    inputSchema: {
      type: 'object',
      properties: {
        timestamp: { type: 'integer', description: 'Unix 时间戳，10 位按秒、13 位按毫秒' },
        date_string: { type: 'string', description: '日期字符串，如 2024-01-01 12:00:00' },
        timezone: { type: 'string', description: 'IANA 时区，如 Asia/Shanghai' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'ntb_cron',
    skill: 'cron',
    description: '生成 Cron 表达式，用于定时任务配置。',
    inputSchema: {
      type: 'object',
      properties: {
        frequency: {
          type: 'string',
          enum: ['daily', 'weekly', 'monthly', 'hourly', 'every_minute', 'custom']
        },
        hour: { type: 'integer', minimum: 0, maximum: 23, default: 0 },
        minute: { type: 'integer', minimum: 0, maximum: 59, default: 0 },
        day_of_month: { type: 'integer', minimum: 1, maximum: 31, default: 1 },
        day_of_week: { type: 'string', enum: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] },
        expression: { type: 'string', description: 'custom 模式的 5 段 Cron 表达式' }
      },
      required: ['frequency'],
      additionalProperties: false
    }
  },
  {
    name: 'ntb_password',
    skill: 'password',
    description: '生成随机密码，可指定长度与字符类型。',
    inputSchema: {
      type: 'object',
      properties: {
        length: { type: 'integer', minimum: 1, maximum: 128, default: 16 },
        include_uppercase: { type: 'boolean', default: true },
        include_lowercase: { type: 'boolean', default: true },
        include_numbers: { type: 'boolean', default: true },
        include_symbols: { type: 'boolean', default: true }
      },
      additionalProperties: false
    }
  },
  {
    name: 'ntb_web_search',
    skill: 'web-search',
    description: '联网搜索公开网页，返回标题、链接与摘要。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '搜索关键词或问题' },
        count: { type: 'integer', minimum: 1, maximum: 10, default: 5 },
        engine: { type: 'string', enum: ['bing', 'duckduckgo'], default: 'bing' }
      },
      required: ['query'],
      additionalProperties: false
    }
  },
  {
    name: 'ntb_web_fetch',
    skill: 'web-fetch',
    description: '读取公开网页或 API 的文本内容，仅支持 http/https 公网地址。',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: '要读取的 http/https 公网地址' },
        max_chars: { type: 'integer', minimum: 500, maximum: 20000, default: 8000 }
      },
      required: ['url'],
      additionalProperties: false
    }
  },
  {
    name: 'ntb_knowledge_search',
    skill: 'knowledge-search',
    description: '检索外挂知识库，返回文件路径、相关度、原文片段与结构化引用。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '检索关键词或问题' },
        top_k: { type: 'integer', minimum: 1, maximum: 20, default: 5 }
      },
      required: ['query'],
      additionalProperties: false
    }
  },
  {
    name: 'ntb_db_query',
    skill: 'db-query',
    description: '执行只读数据库查询（MySQL/PostgreSQL/SQLite）：列出数据库/表或执行 SELECT/SHOW/DESCRIBE/EXPLAIN。',
    inputSchema: DB_QUERY_PARAMETERS
  },
  {
    name: 'ntb_db_schema',
    skill: 'db-schema',
    description: '查询表结构（MySQL/PostgreSQL/SQLite）：字段、建表语句、索引与字段详情。',
    inputSchema: DB_SCHEMA_PARAMETERS
  },
  {
    name: 'ntb_workflow',
    skill: 'workflow',
    description: '运行与管理持久化工作流 DAG：列出/保存/运行工作流、查看运行记录、取消运行与删除工作流。',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'save', 'run', 'runs', 'get', 'delete', 'cancel'],
          description: '操作类型：列出/保存/运行工作流、查看运行记录、取消运行'
        },
        workflow_id: { type: 'string', description: '工作流 ID（run/get/runs 过滤、delete）' },
        run_id: { type: 'string', description: '运行记录 ID（get/cancel）' },
        workflow: { type: 'object', additionalProperties: true, description: 'save 时保存的工作流定义对象' },
        input: { type: 'string', description: 'run 时传给工作流的输入文本' },
        workspace: { type: 'string', description: '运行 Agent 节点使用的工作目录（绝对路径）' },
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 20, description: 'runs 返回的运行记录数量上限' }
      },
      required: ['action'],
      additionalProperties: false
    }
  },
  {
    name: 'ntb_git',
    skill: 'git-workbench',
    description: 'Git 工作台：查看状态/差异/分支/历史，暂存、提交、创建或切换分支，以及按暂存区变更生成提交信息。',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: [
            'status',
            'diff',
            'stage',
            'unstage',
            'commit',
            'branches',
            'create-branch',
            'checkout',
            'log',
            'show',
            'generate-message'
          ],
          description: '操作类型'
        },
        path: { type: 'string', description: 'Git 仓库或仓库内目录路径' },
        files: { type: 'array', items: { type: 'string' }, description: 'stage/unstage 的文件相对路径列表' },
        all: { type: 'boolean', description: 'stage/unstage 是否作用于全部改动' },
        file: { type: 'string', description: 'diff 时只查看指定文件' },
        staged: { type: 'boolean', description: 'diff 时查看暂存区差异' },
        message: { type: 'string', description: 'commit 的提交信息' },
        branch: { type: 'string', description: 'create-branch/checkout 使用的分支名' },
        hash: { type: 'string', description: 'show 的提交哈希' },
        limit: { type: 'integer', minimum: 1, maximum: 100, default: 30, description: 'log 返回的提交数量' },
        style: {
          type: 'string',
          enum: ['conventional', 'simple'],
          default: 'conventional',
          description: 'generate-message 的提交信息风格'
        },
        scope: { type: 'string', description: 'generate-message 可选的作用域提示' }
      },
      required: ['action'],
      additionalProperties: false
    }
  },
  {
    name: 'ntb_network_diagnostics',
    skill: 'network-diagnostics',
    description:
      '网络诊断：查询域名 DNS 记录（A/AAAA/CNAME/MX/NS/TXT/PTR/SRV）、TCP 探测远程主机端口连通性、检查 HTTP 响应头与常见安全响应头。仅允许访问公网地址。',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['dns', 'port', 'headers'],
          description: 'dns 查询 DNS 记录；port 探测 TCP 端口；headers 检查 HTTP 响应头'
        },
        host: { type: 'string', description: 'dns/port 的目标主机名或 IP 地址' },
        type: {
          type: 'string',
          enum: ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'PTR', 'SRV'],
          default: 'A',
          description: 'dns 查询的记录类型'
        },
        port: { type: 'integer', minimum: 1, maximum: 65535, description: 'port 探测的目标 TCP 端口' },
        url: { type: 'string', description: 'headers 检查的 http/https 地址' },
        method: { type: 'string', enum: ['HEAD', 'GET'], default: 'HEAD', description: 'headers 检查的请求方法' },
        timeout_ms: {
          type: 'integer',
          minimum: 500,
          maximum: 15000,
          description: '探测超时时间（毫秒），port 默认 3000，headers 默认 8000'
        }
      },
      required: ['action'],
      additionalProperties: false
    }
  },
  {
    name: 'ntb_subagent',
    skill: 'subagent',
    description:
      '多智能体编排：主 Agent 并行委派多个受限只读子任务（Web/知识库/数据库/工具箱），按并发、超时与 token 预算汇总状态与结果。',
    inputSchema: {
      type: 'object',
      properties: {
        task: { type: 'string', description: '单个子任务描述' },
        tasks: { type: 'array', items: { type: 'string' }, description: '多个并行子任务描述列表' },
        context: { type: 'string', description: '补充背景信息' },
        tool_domains: {
          type: 'array',
          items: { type: 'string', enum: ['web', 'knowledge', 'database', 'utility'] },
          description: '子代理可用的只读工具域，省略时为全部'
        },
        max_concurrency: { type: 'integer', minimum: 1, maximum: 4, default: 3, description: '最大并行子任务数' },
        timeout_seconds: { type: 'integer', minimum: 5, maximum: 300, default: 120, description: '子任务总超时（秒）' },
        token_budget: {
          type: 'integer',
          minimum: 1000,
          maximum: 200000,
          default: 30000,
          description: '子任务共享 token 预算'
        }
      },
      additionalProperties: false
    }
  }
])

export const MCP_SERVER_TOOL_NAMES = Object.freeze(MCP_SERVER_TOOL_DEFINITIONS.map((tool) => tool.name))

export const MCP_GATEWAY_TOOL_DEFINITIONS = Object.freeze([
  {
    name: 'ntb_tool_search',
    skill: 'tool-search',
    description: '渐进式工具发现：按关键词搜索可用工具，返回名称与简短说明，不加载完整参数 Schema。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '关键词，留空列出全部可用工具' },
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 }
      },
      additionalProperties: false
    }
  },
  {
    name: 'ntb_tool_describe',
    skill: 'tool-describe',
    description: '按工具名获取完整说明与参数 Schema，仅在需要时加载。',
    inputSchema: {
      type: 'object',
      properties: {
        names: {
          type: 'array',
          items: { type: 'string' },
          description: '要查看详细说明的工具名列表'
        }
      },
      required: ['names'],
      additionalProperties: false
    }
  },
  {
    name: 'ntb_tool_call',
    skill: 'tool-call',
    description: '调用已发现的工具并传入参数对象。',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '实际工具名' },
        arguments: { type: 'object', additionalProperties: true, description: '工具参数对象' }
      },
      required: ['name'],
      additionalProperties: false
    }
  }
])

export const MCP_GATEWAY_TOOL_NAMES = Object.freeze(MCP_GATEWAY_TOOL_DEFINITIONS.map((tool) => tool.name))

export function isMcpGatewayTool(name) {
  return MCP_GATEWAY_TOOL_NAMES.includes(name)
}

const CUSTOM_TOOL_NAME = /^[a-z][a-z0-9_]{1,63}$/
const PII_PATTERNS = [
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  /\b[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/g,
  /\b(?:\d{4}[ -]?){3}\d{4,7}\b/g,
  /(?<!\d)1[3-9]\d{9}(?!\d)/g
]

export function maskPiiText(value) {
  let text = typeof value === 'string' ? value : value == null ? '' : String(value)
  for (const pattern of PII_PATTERNS) {
    pattern.lastIndex = 0
    text = text.replace(pattern, '[已脱敏]')
  }
  return text
}

export function maskPiiDeep(value, seen = new WeakSet()) {
  if (typeof value === 'string') return maskPiiText(value)
  if (!value || typeof value !== 'object') return value
  if (seen.has(value)) return null
  seen.add(value)
  if (Array.isArray(value)) return value.map((item) => maskPiiDeep(item, seen))
  const result: Record<string, any> = {}
  for (const [key, item] of Object.entries(value)) {
    result[key] = maskPiiDeep(item, seen)
  }
  return result
}

function isReservedMcpCustomToolName(name) {
  return MCP_SERVER_TOOL_NAMES.includes(name) || MCP_GATEWAY_TOOL_NAMES.includes(name)
}

function buildMcpCustomToolName(raw, skill, fallbackSuffix) {
  const explicit = typeof raw?.name === 'string' ? raw.name.trim().toLowerCase() : ''
  if (explicit) return explicit
  const slug = skill
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase()
  return `ntb_${slug || `skill_${fallbackSuffix}`}`
}

export function normalizeMcpCustomTool(raw, fallbackSuffix = 1) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const skill = typeof raw.skill === 'string' ? raw.skill.trim().slice(0, 100) : ''
  if (!skill) return null
  const name = buildMcpCustomToolName(raw, skill, fallbackSuffix)
  if (!CUSTOM_TOOL_NAME.test(name)) return null
  if (isReservedMcpCustomToolName(name)) return null
  const description =
    typeof raw.description === 'string' && raw.description.trim() ? raw.description.trim().slice(0, 500) : ''
  return { name, skill, description }
}

export type McpCustomToolValidationReason = 'missing_skill' | 'invalid_name' | 'reserved_name' | 'duplicate_name'

export interface McpCustomToolValidationResult {
  ok: boolean
  reason?: McpCustomToolValidationReason
  tool?: { name: string; skill: string; description: string }
}

export function validateMcpCustomTool(raw: any, options: any = {}): McpCustomToolValidationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, reason: 'missing_skill' }
  }
  const skill = typeof raw.skill === 'string' ? raw.skill.trim().slice(0, 100) : ''
  if (!skill) return { ok: false, reason: 'missing_skill' }
  const fallbackSuffix = Math.max(1, Math.floor(Number(options?.fallbackSuffix)) || 1)
  const name = buildMcpCustomToolName(raw, skill, fallbackSuffix)
  if (!CUSTOM_TOOL_NAME.test(name)) return { ok: false, reason: 'invalid_name' }
  if (isReservedMcpCustomToolName(name)) return { ok: false, reason: 'reserved_name' }
  const existingSource = Array.isArray(options) ? options : options?.existingNames
  if (existingSource) {
    const existing = new Set<string>()
    for (const item of existingSource) {
      if (typeof item !== 'string') continue
      const normalized = item.trim().toLowerCase()
      if (normalized) existing.add(normalized)
    }
    if (existing.has(name)) return { ok: false, reason: 'duplicate_name' }
  }
  const tool = normalizeMcpCustomTool({ ...raw, name }, fallbackSuffix)
  if (!tool) return { ok: false, reason: 'invalid_name' }
  return { ok: true, tool }
}

const CONNECTION_TOOL_NAMES = new Set(['ntb_db_query', 'ntb_db_schema'])

export function isMcpServerConnectionTool(name) {
  return CONNECTION_TOOL_NAMES.has(name)
}

export function isMcpServerTool(name) {
  return MCP_SERVER_TOOL_NAMES.includes(name)
}

export function getMcpServerTool(name) {
  return MCP_SERVER_TOOL_DEFINITIONS.find((tool) => tool.name === name) || null
}

export function normalizeMcpServerConfig(raw = undefined) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const port = Math.floor(Number(source.port))
  const rateRaw = Math.floor(Number(source.rate_limit_per_min))
  const allowedTools: string[] = []
  const allowedSeen = new Set<string>()
  for (const item of Array.isArray(source.allowed_tools) ? source.allowed_tools : []) {
    const value = typeof item === 'string' ? item.trim().slice(0, 80) : ''
    if (!value || allowedSeen.has(value)) continue
    allowedSeen.add(value)
    allowedTools.push(value)
  }
  const customTools: any[] = []
  const toolSeen = new Set<string>()
  for (const item of Array.isArray(source.custom_tools) ? source.custom_tools : []) {
    if (customTools.length >= MCP_SERVER_MAX_CUSTOM_TOOLS) break
    const tool = normalizeMcpCustomTool(item, customTools.length + 1)
    if (!tool || toolSeen.has(tool.name)) continue
    toolSeen.add(tool.name)
    customTools.push(tool)
  }
  return {
    enabled: source.enabled === true,
    port:
      Number.isFinite(port) && port >= MCP_SERVER_MIN_PORT && port <= MCP_SERVER_MAX_PORT
        ? port
        : MCP_SERVER_DEFAULT_PORT,
    progressive_discovery: source.progressive_discovery === true,
    allowed_tools: allowedTools,
    rate_limit_per_min: Number.isFinite(rateRaw)
      ? Math.min(MCP_SERVER_RATE_LIMIT_MAX, Math.max(0, rateRaw))
      : MCP_SERVER_RATE_LIMIT_DEFAULT,
    audit_log: source.audit_log !== false,
    mask_pii: source.mask_pii !== false,
    allow_write: source.allow_write === true,
    allow_destructive: source.allow_destructive === true,
    custom_tools: customTools
  }
}
