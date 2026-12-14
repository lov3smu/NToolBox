import { app, dialog } from 'electron'
import path from 'path'
import fs from 'fs'
import { log, applyLogLevel } from '../../utils'
import { getConfigPath } from '../../utils/path'
import {
  initCrypto,
  encrypt,
  decrypt,
  isEncrypted,
  decryptDbPassword,
  encryptDbPassword,
  getDecryptFailures,
  resetDecryptFailures
} from '../../utils/crypto'
import { writeFileAtomic, readJsonWithBackup } from '../../utils/atomicFile'
import {
  maskConfigForRenderer,
  proxyUrlHasCredentials,
  restoreMaskedAiApiKeys,
  restoreMaskedDatabaseConnectionPasswords,
  restoreMaskedImageHostSettings,
  restoreMaskedMcpServers,
  restoreMaskedProxyUrl,
  restoreMaskedRedisConnectionPasswords,
  transformImageHostSecrets
} from '../../../shared/secrets'
import { normalizeAgentTaskTemplates } from '../../../shared/agentTask'
import { validateConfig, normalizeShortcuts } from './configValidation'
import { CONFIG_VERSION, migrateConfig, mergeConfig } from './configMigrations'
import { buildConfigDelta } from './configDelta'
import { t } from '.././i18n'
import {
  VALID_CLOSE_ACTIONS,
  VALID_THEMES,
  VALID_THEME_STYLES,
  VALID_FONT_SIZES,
  VALID_FONT_FAMILIES,
  VALID_CONTENT_WIDTHS,
  VALID_BACKGROUND_SIZES,
  BACKGROUND_OPACITY_RANGE,
  BACKGROUND_BLUR_RANGE
} from '../../../shared/constants/app'
import { normalizeLocale } from '../../../shared/i18n'
import { normalizeImageHostConfig } from '../../../shared/imageHosts'
import { normalizeDatabaseEditorConfig } from '../../../shared/databaseEditor'
import { normalizeMcpServers } from '../../../shared/mcp'
import { normalizeMcpServerConfig } from '../../../shared/mcpServer'
import { DEFAULT_SQL_AUDIT_RULES, SQL_AUDIT_RULES } from '../../../shared/sqlAudit'
import { normalizeBackupTask } from '../../../shared/backupTasks'
import { normalizeDisabledSkills, normalizeSkillOverrides } from '../../../shared/skillOverrides'
import { normalizeNetworkConfig, normalizeMarketSources } from '../../../shared/network'
import { normalizeRetentionConfig } from '../../../shared/retention'
import { normalizeAppBackupConfig } from '../../../shared/appBackupSettings'
import { normalizeNotificationConfig } from '../../../shared/notifications'
import { normalizeClipboardHistoryConfig } from '../../../shared/clipboardSettings'
import {
  DEFAULT_REDIS_SCAN_COUNT,
  normalizeRedisConnections,
  normalizeRedisScanCount
} from '../../../shared/redisClient'
import { normalizeTerminalSettings } from '../../../shared/terminalSettings'
import { normalizeCustomProviders } from '../../../shared/customProviders'
import { normalizeMonthlyBudget } from '../../../shared/aiCost'
import { normalizeAiLocalConfig } from '../../../shared/aiLocal'
import { normalizeLogLevel } from '../../../shared/logLevels'
import {
  normalizeAiAgentMaxIterations,
  normalizeAiAgentParallelTools,
  normalizeAiAgentPlanSteps,
  normalizeAiAgentTimeoutMin,
  normalizeAiCompressKeepRecent,
  normalizeAiCompressThreshold,
  normalizeAiMaxAttachments,
  normalizeAiMaxImageMb,
  normalizeAiMaxTextKb,
  normalizeAiPersona,
  normalizeAiRetryConfig,
  normalizeAiTemperature,
  normalizeAiTimeout,
  normalizeAiToolResultMaxKb,
  normalizeAiToolResultRetentionDays,
  normalizeAiToolResultRunKb,
  normalizeAiUsageConfig,
  normalizeMcpToolGrants,
  normalizeScenarioModels,
  normalizeToolAllowlist,
  normalizeToolGrants,
  normalizeToolLoading,
  normalizeToolPolicy
} from '../../../shared/aiBehavior'
import {
  normalizeDatabaseAuditMaxMb,
  normalizeDatabaseDateFormat,
  normalizeDatabaseExportDelimiter,
  normalizeDatabaseExportEncoding,
  normalizeDatabaseExportRows,
  normalizeDatabaseHistoryLimit,
  normalizeDatabaseImportEncoding,
  normalizeDatabaseNullText,
  normalizeDatabasePageSize,
  normalizeDatabaseQueryLimit,
  normalizeDatabaseQueryTimeout,
  normalizeDatabaseRefreshInterval,
  normalizeDatabaseRowDensity,
  normalizeDatabaseTransferBatchSize
} from '../../../shared/databaseClient'
import { normalizePinnedTools, normalizeRecentToolsLimit } from '../../../shared/navTools'
import { normalizeDisabledToolModules } from '../../../shared/toolModules/index.js'
import { normalizeDisabledPluginModules } from '../../../shared/pluginModules'
import { normalizeRecipes } from '../../../shared/recipes'
import { getDefaultShortcuts } from '../../../shared/shortcutActions'
import { normalizeUpdateCheckInterval, normalizeUpdateSkipVersion } from '../../../shared/updater'
import { applyManagedSettings } from '../../../shared/managedProfile'
import { getManagedSettings } from '.././managedProfile'

export { validateConfig }

let config: any = {}
let lastConfigError = ''

export function getConfig() {
  return config
}

export function getLastConfigError() {
  return lastConfigError
}

export function setConfig(newConfig) {
  config = newConfig
}

export function getPublicConfig() {
  return maskConfigForRenderer(config)
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function decryptAiApiKeys(keys) {
  if (!keys || typeof keys !== 'object') return
  for (const [name, value] of Object.entries(keys)) {
    if (typeof value === 'string' && value && isEncrypted(value)) {
      const decrypted = decrypt(value)
      // 解密失败时保留密文：密钥文件恢复后仍可用，避免下一次保存把密钥永久清空
      if (decrypted) keys[name] = decrypted
    }
  }
}

function encryptAiApiKeys(keys) {
  if (!keys || typeof keys !== 'object') return
  for (const [name, value] of Object.entries(keys)) {
    if (typeof value === 'string' && value && !isEncrypted(value)) keys[name] = encrypt(value)
  }
}

const LEGACY_MODEL_NAMES = {
  bailian: {
    'qwen3.8-max': 'Qwen3.8 Max (旗舰)',
    'qwen3.7-plus': 'Qwen3.7 Plus (均衡)',
    'qwen3.8-flash': 'Qwen3.8 Flash (快速)'
  },
  moonshot: {
    'kimi-k3.1-pro': 'Kimi K3.1 Pro (旗舰)',
    'kimi-k3.1-pro-highspeed': 'Kimi K3.1 Pro 高速版',
    'kimi-k3': 'Kimi K3'
  },
  zhipu: {
    'glm-5.3': 'GLM-5.3 (旗舰)',
    'glm-5.2': 'GLM-5.2',
    'glm-5': 'GLM-5',
    'glm-4.7': 'GLM-4.7',
    'glm-4.7-flash': 'GLM-4.7-Flash (免费)'
  },
  minimax: {
    'MiniMax-M3.1-Flash': 'MiniMax M3.1 Flash (快速)',
    'MiniMax-M3': 'MiniMax M3 (旗舰)',
    'MiniMax-M2.7': 'MiniMax M2.7',
    'MiniMax-M2.7-highspeed': 'MiniMax M2.7 高速版'
  },
  volcengine: {
    'doubao-seed-evolving': 'Doubao Seed Evolving',
    'doubao-seed-2.1-pro': 'Doubao Seed 2.1 Pro',
    'doubao-seed-2.0-pro': 'Doubao Seed 2.0 Pro'
  },
  deepseek: {
    'deepseek-v4-pro': 'DeepSeek V4 Pro (旗舰)',
    'deepseek-flash': 'DeepSeek Flash (快速)'
  }
}

function normalizeModelName(type, id, name) {
  const trimmed = typeof name === 'string' ? name.trim() : ''
  if (!trimmed) return id
  return LEGACY_MODEL_NAMES[type]?.[id] === trimmed ? id : trimmed
}

function normalizePositiveInt(value) {
  const num = Number(value)
  if (!Number.isFinite(num) || num <= 0) return 0
  return Math.floor(num)
}

function normalizeInputTypes(value) {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((type) => type === 'text' || type === 'image'))]
}

function normalizeModelPrice(value) {
  if (value === null || value === undefined || value === '') return null
  const price = Number(value)
  if (!Number.isFinite(price) || price < 0) return null
  return Math.round(price * 10000) / 10000
}

function normalizeAiModels(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const result: any = {}
  for (const [type, entry] of Object.entries(raw)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const item: any = entry
    const seen = new Set<any>()
    const models: any[] = []
    if (Array.isArray(item.models)) {
      for (const model of item.models) {
        if (!model || typeof model !== 'object' || typeof model.id !== 'string') continue
        const id = model.id.trim()
        if (!id || seen.has(id)) continue
        seen.add(id)
        const normalized: any = {
          id,
          name: normalizeModelName(type, id, model.name)
        }
        const contextWindow = normalizePositiveInt(model.contextWindow)
        if (contextWindow) normalized.contextWindow = contextWindow
        const maxOutput = normalizePositiveInt(model.maxOutput)
        if (maxOutput) normalized.maxOutput = maxOutput
        const inputTypes = normalizeInputTypes(model.inputTypes)
        if (inputTypes.length > 0) normalized.inputTypes = inputTypes
        const inputPrice = normalizeModelPrice(model.inputPrice)
        if (inputPrice !== null) normalized.inputPrice = inputPrice
        const outputPrice = normalizeModelPrice(model.outputPrice)
        if (outputPrice !== null) normalized.outputPrice = outputPrice
        models.push(normalized)
      }
    }
    const defaultModel = typeof item.default === 'string' ? item.default.trim() : ''
    if (models.length === 0 && !defaultModel) continue
    result[type] = { default: defaultModel, models }
  }
  return result
}

function normalizeBaseUrls(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const result: any = {}
  for (const [type, value] of Object.entries(raw)) {
    if (typeof value !== 'string') continue
    const trimmed = value.trim().replace(/\/+$/, '')
    if (!trimmed) continue
    try {
      const url = new URL(trimmed)
      if (url.protocol !== 'https:' && url.protocol !== 'http:') continue
    } catch {
      continue
    }
    result[type] = trimmed
  }
  return result
}

function normalizeFallbackModels(raw) {
  if (!Array.isArray(raw)) return []
  const result: any[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const value = item.trim()
    const separator = value.indexOf(':')
    if (separator <= 0 || separator === value.length - 1) continue
    if (!result.includes(value)) result.push(value)
    if (result.length >= 5) break
  }
  return result
}

function normalizeAuditRules(raw) {
  const result = { ...DEFAULT_SQL_AUDIT_RULES }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result
  for (const rule of SQL_AUDIT_RULES) {
    if (typeof raw[rule.id] === 'boolean') result[rule.id] = raw[rule.id]
  }
  return result
}

function getDefaultConfigContent() {
  const defaultBasePath = ''
  return {
    config_version: CONFIG_VERSION,
    app: {
      auto_start: true,
      first_launch_done: false,
      onboarding_done: false,
      log_level: normalizeLogLevel(),
      cli_server_enabled: true,
      close_action: 'ask',
      recent_tools_limit: normalizeRecentToolsLimit(),
      pinned_tools: [],
      disabled_modules: [],
      disabled_plugin_modules: [],
      shortcuts: getDefaultShortcuts(),
      retention: normalizeRetentionConfig(),
      backup: normalizeAppBackupConfig()
    },
    appearance: {
      theme: 'system',
      theme_style: 'sapphire',
      font_size: 'medium',
      font_family: 'sans',
      content_width: 'wide',
      background_image: '',
      background_size: 'cover',
      background_opacity: 10,
      background_blur: 0,
      language: 'zh-CN'
    },
    update: {
      auto_update: true,
      check_interval: normalizeUpdateCheckInterval(),
      skip_version: ''
    },
    network: {
      ...normalizeNetworkConfig(),
      market_sources: normalizeMarketSources()
    },
    database: {
      safe_mode: true,
      page_size: normalizeDatabasePageSize(),
      refresh_interval: normalizeDatabaseRefreshInterval(),
      transfer_batch_size: normalizeDatabaseTransferBatchSize(),
      history_limit: normalizeDatabaseHistoryLimit(),
      query_timeout: normalizeDatabaseQueryTimeout(),
      query_auto_limit: true,
      query_limit_rows: normalizeDatabaseQueryLimit(),
      export_default_rows: normalizeDatabaseExportRows(),
      export_delimiter: normalizeDatabaseExportDelimiter(),
      export_encoding: normalizeDatabaseExportEncoding(),
      export_header: true,
      import_encoding: normalizeDatabaseImportEncoding(),
      import_transaction: true,
      null_text: normalizeDatabaseNullText(),
      date_format: normalizeDatabaseDateFormat(),
      row_density: normalizeDatabaseRowDensity(),
      stop_on_error: false,
      exact_count: false,
      audit_max_mb: normalizeDatabaseAuditMaxMb(),
      default_readonly: false,
      auto_reconnect: true,
      pause_polling_hidden: true,
      audit: {
        enabled: false,
        strict: false,
        rules: { ...DEFAULT_SQL_AUDIT_RULES }
      },
      operation_log_enabled: true,
      backup_tasks: [],
      transfer_tasks: [],
      connections: [],
      connection_groups: [],
      editor: normalizeDatabaseEditorConfig()
    },
    redis: {
      connections: [],
      scan_count: DEFAULT_REDIS_SCAN_COUNT
    },
    terminal: normalizeTerminalSettings(),
    sql_generator: {
      base_path: defaultBasePath,
      developer: {
        ch_name: '张三',
        en_name: 'zhangsan'
      },
      text_edit_app: '',
      databases: [
        'order_db',
        'product_db',
        'community_db',
        'content_db',
        'device_db',
        'main_db',
        'promotion_db',
        'ota_db',
        'payment_db',
        'pmp_db',
        'report_db',
        'report_data_db',
        'sharespace_db',
        'user_db',
        'workbench_db',
        'worktask_db',
        'data_warehouse_db'
      ],
      script_types: [
        { name: 'DDL', description: 'Data Definition Language (CREATE, ALTER, DROP)' },
        { name: 'DML', description: 'Data Manipulation Language (INSERT, UPDATE, DELETE)' },
        { name: 'DQL', description: 'Data Query Language (SELECT)' }
      ]
    },
    file_manager: {
      root_path: ''
    },
    recipes: [],
    ai: {
      provider: 'bailian',
      keys: {
        bailian: '',
        moonshot: '',
        zhipu: '',
        minimax: '',
        minimax_group_id: '',
        volcengine: '',
        volcengine_endpoint_id: '',
        deepseek: '',
        mimo: '',
        opencode: '',
        opencode_go: '',
        openai: '',
        google: '',
        anthropic: ''
      },
      base_urls: {},
      models: {},
      custom_providers: [],
      monthly_budget: 0,
      fallback: {
        enabled: true,
        models: []
      },
      persona: '',
      temperature: null,
      timeout: normalizeAiTimeout(),
      connection_timeout: 10,
      retry: normalizeAiRetryConfig(),
      usage: normalizeAiUsageConfig(),
      context: {
        compress_threshold: normalizeAiCompressThreshold(),
        keep_recent: normalizeAiCompressKeepRecent()
      },
      attachments: {
        max_count: normalizeAiMaxAttachments(),
        max_image_mb: normalizeAiMaxImageMb(),
        max_text_kb: normalizeAiMaxTextKb()
      },
      agent: {
        max_iterations: normalizeAiAgentMaxIterations(),
        timeout_min: normalizeAiAgentTimeoutMin(),
        max_plan_steps: normalizeAiAgentPlanSteps(),
        max_parallel_tools: normalizeAiAgentParallelTools(),
        scenario_models: normalizeScenarioModels(),
        tool_policy: normalizeToolPolicy('all'),
        chat_only: false,
        tool_loading: normalizeToolLoading(),
        tool_allowlist: normalizeToolAllowlist(),
        mcp_tool_grants: normalizeMcpToolGrants(),
        tool_grants: normalizeToolGrants()
      },
      local: normalizeAiLocalConfig(),
      task_templates: [],
      tool_result: {
        max_kb: normalizeAiToolResultMaxKb(),
        run_kb: normalizeAiToolResultRunKb(),
        retention_days: normalizeAiToolResultRetentionDays()
      }
    },
    memory: {
      auto_capture: true,
      local_embedding: false
    },
    image_hosting: normalizeImageHostConfig(),
    extensions: {
      mcp_servers: [],
      mcp_server: normalizeMcpServerConfig(),
      disabled_skills: [],
      skill_overrides: {}
    },
    notifications: normalizeNotificationConfig(),
    clipboard_history: normalizeClipboardHistoryConfig()
  }
}

function normalizeAppConfig(raw, defaults, rawApp: any = {}) {
  const source = isPlainObject(raw) ? raw : {}
  const explicit = isPlainObject(rawApp) ? rawApp : {}
  const appConfig = {
    auto_start: typeof source.auto_start === 'boolean' ? source.auto_start : defaults.auto_start,
    first_launch_done:
      typeof source.first_launch_done === 'boolean' ? source.first_launch_done : defaults.first_launch_done,
    onboarding_done:
      typeof explicit.onboarding_done === 'boolean' ? explicit.onboarding_done : source.first_launch_done === true,
    log_level: normalizeLogLevel(source.log_level),
    cli_server_enabled:
      typeof source.cli_server_enabled === 'boolean' ? source.cli_server_enabled : defaults.cli_server_enabled,
    close_action: VALID_CLOSE_ACTIONS.includes(source.close_action) ? source.close_action : defaults.close_action,
    recent_tools_limit: normalizeRecentToolsLimit(source.recent_tools_limit),
    pinned_tools: normalizePinnedTools(source.pinned_tools),
    disabled_modules: normalizeDisabledToolModules(source.disabled_modules),
    disabled_plugin_modules: normalizeDisabledPluginModules(source.disabled_plugin_modules),
    shortcuts: normalizeShortcuts(source.shortcuts, defaults.shortcuts),
    retention: normalizeRetentionConfig(source.retention),
    backup: normalizeAppBackupConfig(source.backup)
  }
  return appConfig
}

function normalizeDatabaseConfig(raw, defaults) {
  const source = isPlainObject(raw) ? raw : {}
  const audit = isPlainObject(source.audit) ? source.audit : {}
  const connections = Array.isArray(source.connections)
    ? source.connections.filter((item) => item && typeof item === 'object' && !Array.isArray(item))
    : []
  let connectionGroups = Array.isArray(source.connection_groups)
    ? source.connection_groups.filter((name) => typeof name === 'string' && name.trim()).map((name) => name.trim())
    : []
  connectionGroups = [...new Set(connectionGroups)]
  return {
    safe_mode: typeof source.safe_mode === 'boolean' ? source.safe_mode : defaults.safe_mode,
    page_size: normalizeDatabasePageSize(source.page_size),
    refresh_interval: normalizeDatabaseRefreshInterval(source.refresh_interval),
    transfer_batch_size: normalizeDatabaseTransferBatchSize(source.transfer_batch_size),
    history_limit: normalizeDatabaseHistoryLimit(source.history_limit),
    query_timeout: normalizeDatabaseQueryTimeout(source.query_timeout),
    query_auto_limit:
      typeof source.query_auto_limit === 'boolean' ? source.query_auto_limit : defaults.query_auto_limit,
    query_limit_rows: normalizeDatabaseQueryLimit(source.query_limit_rows),
    export_default_rows: normalizeDatabaseExportRows(source.export_default_rows),
    export_delimiter: normalizeDatabaseExportDelimiter(source.export_delimiter),
    export_encoding: normalizeDatabaseExportEncoding(source.export_encoding),
    export_header: typeof source.export_header === 'boolean' ? source.export_header : defaults.export_header,
    import_encoding: normalizeDatabaseImportEncoding(source.import_encoding),
    import_transaction:
      typeof source.import_transaction === 'boolean' ? source.import_transaction : defaults.import_transaction,
    null_text: normalizeDatabaseNullText(source.null_text),
    date_format: normalizeDatabaseDateFormat(source.date_format),
    row_density: normalizeDatabaseRowDensity(source.row_density),
    stop_on_error: typeof source.stop_on_error === 'boolean' ? source.stop_on_error : defaults.stop_on_error,
    exact_count: typeof source.exact_count === 'boolean' ? source.exact_count : defaults.exact_count,
    audit_max_mb: normalizeDatabaseAuditMaxMb(source.audit_max_mb),
    default_readonly:
      typeof source.default_readonly === 'boolean' ? source.default_readonly : defaults.default_readonly,
    auto_reconnect: typeof source.auto_reconnect === 'boolean' ? source.auto_reconnect : defaults.auto_reconnect,
    pause_polling_hidden:
      typeof source.pause_polling_hidden === 'boolean' ? source.pause_polling_hidden : defaults.pause_polling_hidden,
    audit: {
      enabled: typeof audit.enabled === 'boolean' ? audit.enabled : defaults.audit.enabled,
      strict: typeof audit.strict === 'boolean' ? audit.strict : defaults.audit.strict,
      rules: normalizeAuditRules(audit.rules)
    },
    operation_log_enabled:
      typeof source.operation_log_enabled === 'boolean' ? source.operation_log_enabled : defaults.operation_log_enabled,
    backup_tasks: Array.isArray(source.backup_tasks)
      ? source.backup_tasks.map(normalizeBackupTask).filter((task) => task.id)
      : [],
    transfer_tasks: Array.isArray(source.transfer_tasks) ? source.transfer_tasks : [],
    connections,
    connection_groups: connectionGroups,
    editor: normalizeDatabaseEditorConfig(source.editor)
  }
}

function normalizeRedisConfig(raw) {
  const source = isPlainObject(raw) ? raw : {}
  return {
    connections: normalizeRedisConnections(source.connections),
    scan_count: normalizeRedisScanCount(source.scan_count)
  }
}

function normalizeSqlGeneratorConfig(raw, defaults) {
  const source = isPlainObject(raw) ? raw : {}
  const developer = isPlainObject(source.developer) ? source.developer : {}
  const databases = Array.isArray(source.databases)
    ? source.databases.filter((name) => typeof name === 'string')
    : defaults.databases
  const scriptTypes = Array.isArray(source.script_types)
    ? source.script_types
        .filter((item) => item && typeof item === 'object' && typeof item.name === 'string')
        .map((item) => ({
          name: item.name,
          description: typeof item.description === 'string' ? item.description : ''
        }))
    : defaults.script_types
  return {
    base_path: typeof source.base_path === 'string' ? source.base_path : defaults.base_path,
    developer: {
      ch_name: typeof developer.ch_name === 'string' ? developer.ch_name : defaults.developer.ch_name,
      en_name: typeof developer.en_name === 'string' ? developer.en_name : defaults.developer.en_name
    },
    text_edit_app: typeof source.text_edit_app === 'string' ? source.text_edit_app : defaults.text_edit_app,
    databases,
    script_types: scriptTypes
  }
}

function normalizeFileManagerConfig(raw, defaults) {
  const source = isPlainObject(raw) ? raw : {}
  return {
    root_path: typeof source.root_path === 'string' ? source.root_path : defaults.root_path
  }
}

function normalizeAiConfig(raw, defaults) {
  const source = isPlainObject(raw) ? raw : {}
  const keys = {
    ...defaults.keys,
    ...(isPlainObject(source.keys) ? source.keys : {})
  }
  const fallback = isPlainObject(source.fallback) ? source.fallback : {}
  const context = isPlainObject(source.context) ? source.context : {}
  const attachments = isPlainObject(source.attachments) ? source.attachments : {}
  const agent = isPlainObject(source.agent) ? source.agent : {}
  const toolResult = isPlainObject(source.tool_result) ? source.tool_result : {}
  const connectionTimeout = normalizePositiveInt(source.connection_timeout)
  return {
    provider: typeof source.provider === 'string' && source.provider ? source.provider : defaults.provider,
    keys,
    base_urls: normalizeBaseUrls(source.base_urls),
    models: normalizeAiModels(source.models),
    custom_providers: normalizeCustomProviders(source.custom_providers),
    monthly_budget: normalizeMonthlyBudget(source.monthly_budget),
    fallback: {
      enabled: typeof fallback.enabled === 'boolean' ? fallback.enabled : defaults.fallback.enabled,
      models: normalizeFallbackModels(fallback.models)
    },
    persona: normalizeAiPersona(source.persona),
    temperature: normalizeAiTemperature(source.temperature),
    timeout: normalizeAiTimeout(source.timeout),
    connection_timeout: connectionTimeout || defaults.connection_timeout,
    retry: normalizeAiRetryConfig(source.retry),
    usage: normalizeAiUsageConfig(source.usage),
    context: {
      compress_threshold: normalizeAiCompressThreshold(context.compress_threshold),
      keep_recent: normalizeAiCompressKeepRecent(context.keep_recent)
    },
    attachments: {
      max_count: normalizeAiMaxAttachments(attachments.max_count),
      max_image_mb: normalizeAiMaxImageMb(attachments.max_image_mb),
      max_text_kb: normalizeAiMaxTextKb(attachments.max_text_kb)
    },
    agent: {
      max_iterations: normalizeAiAgentMaxIterations(agent.max_iterations),
      timeout_min: normalizeAiAgentTimeoutMin(agent.timeout_min),
      max_plan_steps: normalizeAiAgentPlanSteps(agent.max_plan_steps),
      max_parallel_tools: normalizeAiAgentParallelTools(agent.max_parallel_tools),
      scenario_models: normalizeScenarioModels(agent.scenario_models),
      tool_policy: normalizeToolPolicy(agent.tool_policy),
      chat_only: agent.chat_only === true,
      tool_loading: normalizeToolLoading(agent.tool_loading),
      tool_allowlist: normalizeToolAllowlist(agent.tool_allowlist),
      mcp_tool_grants: normalizeMcpToolGrants(agent.mcp_tool_grants),
      tool_grants: normalizeToolGrants(agent.tool_grants)
    },
    local: normalizeAiLocalConfig(source.local),
    task_templates: normalizeAgentTaskTemplates(source.task_templates),
    tool_result: {
      max_kb: normalizeAiToolResultMaxKb(toolResult.max_kb),
      run_kb: normalizeAiToolResultRunKb(toolResult.run_kb),
      retention_days: normalizeAiToolResultRetentionDays(toolResult.retention_days)
    }
  }
}

function clampRange(value, [min, max]: readonly [number, number], fallback) {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, Math.round(num)))
}

export function normalizeConfig(raw) {
  const defaults = getDefaultConfigContent()
  const merged = mergeConfig(defaults, isPlainObject(raw) ? raw : {})
  const rawApp = isPlainObject(raw) && isPlainObject(raw.app) ? raw.app : {}
  const appearance = isPlainObject(merged.appearance) ? merged.appearance : {}
  const update = isPlainObject(merged.update) ? merged.update : {}
  const network: any = normalizeNetworkConfig(merged.network)
  network.market_sources = normalizeMarketSources(merged.network?.market_sources ?? defaults.network.market_sources)
  const memory = isPlainObject(merged.memory) ? merged.memory : {}
  const extensions = isPlainObject(merged.extensions) ? merged.extensions : {}

  const normalized: any = {
    config_version: CONFIG_VERSION,
    app: normalizeAppConfig(merged.app, defaults.app, rawApp),
    appearance: {
      theme: VALID_THEMES.includes(appearance.theme) ? appearance.theme : defaults.appearance.theme,
      theme_style: VALID_THEME_STYLES.includes(appearance.theme_style)
        ? appearance.theme_style
        : defaults.appearance.theme_style,
      font_size: VALID_FONT_SIZES.includes(appearance.font_size) ? appearance.font_size : defaults.appearance.font_size,
      font_family: VALID_FONT_FAMILIES.includes(appearance.font_family)
        ? appearance.font_family
        : defaults.appearance.font_family,
      content_width: VALID_CONTENT_WIDTHS.includes(appearance.content_width)
        ? appearance.content_width
        : defaults.appearance.content_width,
      background_image:
        typeof appearance.background_image === 'string' ? path.basename(appearance.background_image) : '',
      background_size: VALID_BACKGROUND_SIZES.includes(appearance.background_size)
        ? appearance.background_size
        : defaults.appearance.background_size,
      background_opacity: clampRange(
        appearance.background_opacity,
        BACKGROUND_OPACITY_RANGE,
        defaults.appearance.background_opacity
      ),
      background_blur: clampRange(
        appearance.background_blur,
        BACKGROUND_BLUR_RANGE,
        defaults.appearance.background_blur
      ),
      language: normalizeLocale(appearance.language)
    },
    update: {
      auto_update: typeof update.auto_update === 'boolean' ? update.auto_update : defaults.update.auto_update,
      check_interval: normalizeUpdateCheckInterval(update.check_interval),
      skip_version: normalizeUpdateSkipVersion(update.skip_version)
    },
    network,
    database: normalizeDatabaseConfig(merged.database, defaults.database),
    redis: normalizeRedisConfig(merged.redis),
    terminal: normalizeTerminalSettings(merged.terminal),
    sql_generator: normalizeSqlGeneratorConfig(merged.sql_generator, defaults.sql_generator),
    file_manager: normalizeFileManagerConfig(merged.file_manager, defaults.file_manager),
    recipes: normalizeRecipes(merged.recipes),
    ai: normalizeAiConfig(merged.ai, defaults.ai),
    memory: {
      auto_capture: typeof memory.auto_capture === 'boolean' ? memory.auto_capture : defaults.memory.auto_capture,
      local_embedding:
        typeof memory.local_embedding === 'boolean' ? memory.local_embedding : defaults.memory.local_embedding
    },
    image_hosting: normalizeImageHostConfig(merged.image_hosting),
    extensions: {
      mcp_servers: normalizeMcpServers(extensions.mcp_servers),
      mcp_server: normalizeMcpServerConfig(extensions.mcp_server),
      disabled_skills: normalizeDisabledSkills(extensions.disabled_skills),
      skill_overrides: normalizeSkillOverrides(extensions.skill_overrides)
    },
    notifications: normalizeNotificationConfig(merged.notifications),
    clipboard_history: normalizeClipboardHistoryConfig(merged.clipboard_history)
  }
  // 保留未识别的顶层字段，避免旧版本/插件扩展字段在保存时被静默丢弃
  if (isPlainObject(raw)) {
    for (const [key, value] of Object.entries(raw)) {
      if (!(key in normalized)) normalized[key] = value
    }
  }
  return normalized
}

function transformMcpServerSecrets(servers, transform) {
  if (!Array.isArray(servers)) return
  for (const server of servers) {
    for (const field of ['env', 'headers']) {
      const values = server?.[field]
      if (!values || typeof values !== 'object' || Array.isArray(values)) continue
      for (const [key, value] of Object.entries(values)) {
        if (typeof value !== 'string' || !value) continue
        values[key] = transform(value)
      }
    }
  }
}

function decryptSecrets(target) {
  decryptAiApiKeys(target.ai?.keys)
  if (Array.isArray(target.database?.connections)) {
    for (const conn of target.database.connections) {
      if (!conn.password || !isEncrypted(conn.password)) continue
      const decrypted = decryptDbPassword(conn.password)
      if (decrypted) conn.password = decrypted
    }
  }
  if (Array.isArray(target.redis?.connections)) {
    for (const conn of target.redis.connections) {
      if (!conn.password || !isEncrypted(conn.password)) continue
      const decrypted = decryptDbPassword(conn.password)
      if (decrypted) conn.password = decrypted
    }
  }
  const decryptKeep = (value) => {
    if (!isEncrypted(value)) return value
    return decrypt(value) || value
  }
  transformImageHostSecrets(target.image_hosting, decryptKeep)
  transformMcpServerSecrets(target.extensions?.mcp_servers, decryptKeep)
  const proxyUrl = target.network?.proxy?.url
  if (typeof proxyUrl === 'string' && proxyUrl && isEncrypted(proxyUrl)) {
    target.network.proxy.url = decryptKeep(proxyUrl)
  }
}

async function persistConfig(source) {
  const configPath = getConfigPath()
  const configToSave = JSON.parse(JSON.stringify(source))
  if (Array.isArray(configToSave.database?.connections)) {
    for (const conn of configToSave.database.connections) {
      if (conn.password && conn.savePassword) {
        conn.password = encryptDbPassword(conn.password)
      } else if (conn.password && !conn.savePassword) {
        conn.password = ''
      }
    }
  }
  if (Array.isArray(configToSave.redis?.connections)) {
    for (const conn of configToSave.redis.connections) {
      if (conn.password && conn.savePassword) {
        conn.password = encryptDbPassword(conn.password)
      } else if (conn.password && !conn.savePassword) {
        conn.password = ''
      }
    }
  }
  encryptAiApiKeys(configToSave.ai?.keys)
  transformImageHostSecrets(configToSave.image_hosting, (value) => (isEncrypted(value) ? value : encrypt(value)))
  transformMcpServerSecrets(configToSave.extensions?.mcp_servers, (value) =>
    isEncrypted(value) ? value : encrypt(value)
  )
  const proxyUrl = configToSave.network?.proxy?.url
  if (typeof proxyUrl === 'string' && proxyUrl && !isEncrypted(proxyUrl) && proxyUrlHasCredentials(proxyUrl)) {
    configToSave.network.proxy.url = encrypt(proxyUrl)
  }
  await writeFileAtomic(configPath, JSON.stringify(configToSave, null, 2), 'utf8')
  try {
    await fs.promises.copyFile(configPath, `${configPath}.bak`)
  } catch (error) {
    log.error('备份配置文件失败:', error)
  }
}

async function createDefaultConfig() {
  try {
    const defaultConfig = getDefaultConfigContent()
    const configPath = getConfigPath()
    await writeFileAtomic(configPath, JSON.stringify(defaultConfig, null, 2), 'utf8')
    log.info('已创建默认配置文件:', configPath)
    return defaultConfig
  } catch (error) {
    log.error('创建默认配置文件失败:', error)
    throw error
  }
}

export async function loadConfig() {
  try {
    await initCrypto()

    const configPath = getConfigPath()
    let parsed
    try {
      parsed = await readJsonWithBackup(configPath)
    } catch (readError) {
      if (readError.code === 'ENOENT') {
        log.info('配置文件不存在，创建默认配置')
        config = await createDefaultConfig()
        return config
      }
      throw readError
    }
    if (parsed.recovered) log.warn('配置文件解析失败，已使用 .bak 备份恢复')

    const migration = migrateConfig(parsed.data)
    // 先解密再归一化：代理密码等密文字段必须还原后才能通过 URL 校验
    resetDecryptFailures()
    decryptSecrets(migration.config)
    if (getDecryptFailures() > 0) {
      lastConfigError = `有 ${getDecryptFailures()} 项密钥解密失败（.dbkey 可能已变化），对应密钥未覆盖，请检查或重新填写`
      log.warn(lastConfigError)
    }
    // 托管配置先于归一化注入，非法/越界值会像普通配置一样被校验与收敛
    applyManagedSettings(migration.config, getManagedSettings())
    config = normalizeConfig(migration.config)
    applyLogLevel(config.app?.log_level)

    if (migration.migrated) {
      await persistConfig(config)
      log.info(`配置文件已迁移到版本 ${CONFIG_VERSION}`)
    }

    log.info('配置文件加载成功')
    return config
  } catch (error) {
    if (error instanceof SyntaxError) {
      log.error('配置文件 JSON 格式错误:', error)
      dialog.showErrorBox(
        t('配置错误'),
        t('配置文件 config.json 格式错误，请检查 JSON 语法：\n{error}', { error: error.message })
      )
    } else {
      log.error('加载配置文件失败:', error)
      dialog.showErrorBox(t('配置错误'), t('无法加载配置文件 config.json：\n{error}', { error: error.message }))
    }
    ;(app as any).isQuitting = true
    app.quit()
    return null
  }
}

async function saveConfigNow(newConfig) {
  try {
    const mergedConfig = mergeConfig(config, newConfig)
    mergedConfig.ai = {
      ...mergedConfig.ai,
      keys: restoreMaskedAiApiKeys(mergedConfig.ai?.keys, config.ai?.keys)
    }
    mergedConfig.image_hosting = restoreMaskedImageHostSettings(mergedConfig.image_hosting, config.image_hosting)
    if (Array.isArray(mergedConfig.database?.connections)) {
      mergedConfig.database.connections = restoreMaskedDatabaseConnectionPasswords(
        mergedConfig.database.connections,
        config.database?.connections
      )
    }
    if (Array.isArray(mergedConfig.redis?.connections)) {
      mergedConfig.redis.connections = restoreMaskedRedisConnectionPasswords(
        mergedConfig.redis.connections,
        config.redis?.connections
      )
    }
    if (mergedConfig.network?.proxy) {
      mergedConfig.network.proxy.url = restoreMaskedProxyUrl(mergedConfig.network.proxy.url, config.network?.proxy?.url)
    }
    if (mergedConfig.extensions && Array.isArray(mergedConfig.extensions.mcp_servers)) {
      mergedConfig.extensions.mcp_servers = restoreMaskedMcpServers(
        mergedConfig.extensions.mcp_servers,
        config.extensions?.mcp_servers
      )
    }
    applyManagedSettings(mergedConfig, getManagedSettings())
    const error = validateConfig(mergedConfig)
    if (error) {
      log.error('配置校验失败:', error)
      lastConfigError = error
      return false
    }

    const normalized = normalizeConfig(mergedConfig)
    await persistConfig(normalized)
    config = normalized
    lastConfigError = ''
    applyLogLevel(config.app?.log_level)
    log.info('配置保存成功')
    return true
  } catch (error) {
    log.error('保存配置文件失败:', error)
    lastConfigError = error.message
    return false
  }
}

let saveChain: Promise<any> = Promise.resolve()

function enqueueSaveTask(task: () => Promise<any>) {
  const next = saveChain.then(task)
  saveChain = next.catch(() => {})
  return next
}

export function saveConfig(newConfig) {
  return enqueueSaveTask(() => saveConfigNow(newConfig))
}

// 局部写入：只提交变更字段，在写队列内基于主进程最新配置合并，避免渲染层旧快照覆盖其他改动
export function patchConfig(partial, base = undefined) {
  if (!partial || typeof partial !== 'object' || Array.isArray(partial)) return Promise.resolve(false)
  return enqueueSaveTask(() => {
    const delta = base === undefined ? partial : buildConfigDelta(base, partial, config)
    return saveConfigNow(delta)
  })
}

// 重新加载磁盘配置：排入写队列，避免与在途保存交错覆盖
export function reloadConfig() {
  return enqueueSaveTask(() => loadConfig())
}
