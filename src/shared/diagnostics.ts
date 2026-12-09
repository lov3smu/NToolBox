// 诊断报告：仅供排障与问题上报使用，只包含非敏感摘要。
// 报告文本属于技术产物（类似日志文件），使用英文标签，不做界面级本地化。

const MAX_LOG_LINES = 200
const MAX_LOG_CHARS = 20000
const TOP_TABLE_COUNT = 10

const SECRET_RULES: Array<[RegExp, string]> = [
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer ***'],
  [/\bsk-[A-Za-z0-9_-]{4,}/g, 'sk-***'],
  [/\bgh[pousr]_[A-Za-z0-9]{8,}/g, 'gh_***'],
  [/\b([a-z][a-z0-9+.-]*:\/\/[^/\s:@]+):([^@\s/]+)@/gi, '$1:***@'],
  [
    /\b(password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|authorization)\s*[=:]\s*("?)[^\s",;&]{3,}\2/gi,
    '$1=***'
  ]
]

function asObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

function asArray(value) {
  return Array.isArray(value) ? value : []
}

function asString(value, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

function asCount(value) {
  const num = Number(value)
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0
}

export function redactDiagnosticText(text, { homeDir = '' } = {}) {
  let result = String(text ?? '')
  if (homeDir) {
    const variants = new Set([homeDir, homeDir.replace(/\\/g, '/'), homeDir.replace(/\//g, '\\')])
    for (const variant of variants) {
      if (variant) result = result.split(variant).join('~')
    }
  }
  for (const [pattern, replacement] of SECRET_RULES) {
    result = result.replace(pattern, replacement)
  }
  return result
}

export function tailLogLines(content, { maxLines = MAX_LOG_LINES, maxChars = MAX_LOG_CHARS } = {}) {
  const lines = String(content ?? '').split(/\r?\n/)
  const tail = lines
    .slice(Math.max(0, lines.length - maxLines))
    .join('\n')
    .trim()
  if (tail.length <= maxChars) return tail
  return `…\n${tail.slice(tail.length - maxChars)}`
}

function summarizeStorage(storage) {
  const raw = asObject(storage)
  if (!raw.success) return { success: false }
  const tables = asArray(raw.tables)
  const database = asObject(raw.database)
  return {
    success: true,
    databaseBytes: asCount(database.size),
    walBytes: asCount(database.walSize),
    tableCount: tables.length,
    totalRows: tables.reduce((sum, table) => sum + asCount(table?.rows), 0),
    topTables: [...tables]
      .sort((a, b) => asCount(b?.bytes) - asCount(a?.bytes))
      .slice(0, TOP_TABLE_COUNT)
      .map((table) => ({
        name: asString(table?.name),
        rows: asCount(table?.rows),
        bytes: table?.bytes == null ? null : asCount(table.bytes)
      }))
  }
}

function summarizeChecks(checks) {
  const raw = asObject(checks)
  return {
    databaseIntegrity: asString(raw.databaseIntegrity, 'unknown'),
    proxyMode: asString(raw.proxyMode, 'system'),
    marketSources: asCount(raw.marketSources),
    mcpServer: asString(raw.mcpServer, 'unknown'),
    mcpPort: asCount(raw.mcpPort),
    cliServer: asString(raw.cliServer, 'unknown'),
    scheduledTasks: asCount(raw.scheduledTasks)
  }
}

export function buildDiagnosticsReport({
  app = {},
  config = {},
  configError = '',
  storage = null,
  extensions = {},
  checks = null,
  logTail = '',
  homeDir = '',
  now = Date.now()
}: any = {}) {
  const source = asObject(app)
  const appearance = asObject(config.appearance)
  const appConfig = asObject(config.app)
  return {
    kind: 'ntoolbox-diagnostics',
    version: 1,
    generatedAt: now,
    app: {
      version: asString(source.version),
      electron: asString(source.electron),
      node: asString(source.node),
      chrome: asString(source.chrome),
      platform: asString(source.platform),
      arch: asString(source.arch),
      locale: asString(appearance.language, 'zh-CN'),
      theme: asString(appearance.theme, 'system'),
      themeStyle: asString(appearance.theme_style, 'sapphire'),
      fontSize: asString(appearance.font_size, 'medium'),
      logLevel: asString(appConfig.log_level, 'info')
    },
    config: {
      error: redactDiagnosticText(configError, { homeDir })
    },
    storage: summarizeStorage(storage),
    checks: summarizeChecks(checks),
    extensions: {
      skills: asCount(extensions.skills),
      plugins: asCount(extensions.plugins),
      connectors: asCount(extensions.connectors),
      disabledSkills: asCount(extensions.disabledSkills),
      configuredProviders: asCount(extensions.configuredProviders)
    },
    logTail: redactDiagnosticText(logTail, { homeDir })
  }
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0
  if (value < 1024) return `${value} B`
  const units = ['KB', 'MB', 'GB']
  let size = value / 1024
  let index = 0
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024
    index += 1
  }
  return `${size.toFixed(1)} ${units[index]}`
}

export function formatDiagnosticsText(report) {
  const data = asObject(report)
  const app = asObject(data.app)
  const config = asObject(data.config)
  const storage = asObject(data.storage)
  const checks = asObject(data.checks)
  const extensions = asObject(data.extensions)
  const lines = [
    `NToolBox Diagnostics Report v${asCount(data.version) || 1}`,
    `generated_at: ${new Date(Number(data.generatedAt) || Date.now()).toISOString()}`,
    '',
    '[app]',
    `version: ${asString(app.version) || 'unknown'}`,
    `electron: ${asString(app.electron) || 'unknown'}`,
    `node: ${asString(app.node) || 'unknown'}`,
    `chrome: ${asString(app.chrome) || 'unknown'}`,
    `platform: ${asString(app.platform) || 'unknown'} / ${asString(app.arch) || 'unknown'}`,
    `locale: ${asString(app.locale)}`,
    `theme: ${asString(app.theme)} / ${asString(app.themeStyle)}`,
    `font_size: ${asString(app.fontSize)}`,
    `log_level: ${asString(app.logLevel)}`,
    '',
    '[config]',
    `last_error: ${asString(config.error) || 'none'}`,
    '',
    '[storage]',
    storage.success ? `database_bytes: ${formatBytes(storage.databaseBytes)}` : 'database_readable: false',
    ...(storage.success
      ? [
          `wal_bytes: ${formatBytes(storage.walBytes)}`,
          `tables: ${asCount(storage.tableCount)}`,
          `total_rows: ${asCount(storage.totalRows)}`,
          'top_tables:',
          ...asArray(storage.topTables).map(
            (table) =>
              `  - ${asString(table?.name)} rows=${asCount(table?.rows)} bytes=${table?.bytes == null ? 'n/a' : asCount(table?.bytes)}`
          )
        ]
      : []),
    '',
    '[self_check]',
    `database_integrity: ${asString(checks.databaseIntegrity, 'unknown')}`,
    `proxy_mode: ${asString(checks.proxyMode, 'system')}`,
    `market_sources: ${asCount(checks.marketSources)}`,
    `mcp_server: ${asString(checks.mcpServer, 'unknown')}${asCount(checks.mcpPort) ? ` port=${asCount(checks.mcpPort)}` : ''}`,
    `cli_server: ${asString(checks.cliServer, 'unknown')}`,
    `scheduled_tasks: ${asCount(checks.scheduledTasks)}`,
    '',
    '[extensions]',
    `skills: ${asCount(extensions.skills)}`,
    `plugins: ${asCount(extensions.plugins)}`,
    `connectors: ${asCount(extensions.connectors)}`,
    `disabled_skills: ${asCount(extensions.disabledSkills)}`,
    `configured_ai_providers: ${asCount(extensions.configuredProviders)}`,
    '',
    '[log_tail]',
    asString(data.logTail) || '(empty)',
    ''
  ]
  return lines.join('\n')
}
