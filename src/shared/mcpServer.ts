export const MCP_SERVER_PROTOCOL_VERSION = '2025-03-26'
export const MCP_SERVER_DEFAULT_PORT = 39217
export const MCP_SERVER_MIN_PORT = 1024
export const MCP_SERVER_MAX_PORT = 65535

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
      '调用 NToolBox 工具箱的精确计算能力：编码/解码、文本转换、正则测试、文本对比、模板查询、JSON 格式化与 YAML 校验。',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['codec', 'text', 'regex', 'diff', 'template', 'json', 'yaml'],
          description: '要调用的工具能力'
        },
        text: { type: 'string', description: 'codec/text/regex 操作的输入文本' },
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
        limit: { type: 'integer', minimum: 1, maximum: 500, default: 100 }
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
  }
])

export const MCP_SERVER_TOOL_NAMES = Object.freeze(MCP_SERVER_TOOL_DEFINITIONS.map((tool) => tool.name))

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
  return {
    enabled: source.enabled === true,
    port:
      Number.isFinite(port) && port >= MCP_SERVER_MIN_PORT && port <= MCP_SERVER_MAX_PORT
        ? port
        : MCP_SERVER_DEFAULT_PORT
  }
}
