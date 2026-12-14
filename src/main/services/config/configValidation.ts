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
import { t } from '.././i18n'
import { LOCALE_VALUES } from '../../../shared/i18n'
import { ALL_SHORTCUT_KEYS } from '../../../shared/shortcutActions'
import {
  DATABASE_EDITOR_THEMES,
  DATABASE_EDITOR_BOOLEAN_KEYS,
  DATABASE_EDITOR_FONT_SIZES,
  DATABASE_EDITOR_TAB_SIZES
} from '../../../shared/databaseEditor'
import { normalizeMcpServer } from '../../../shared/mcp'
import {
  MCP_SERVER_MAX_CUSTOM_TOOLS,
  MCP_SERVER_MAX_PORT,
  MCP_SERVER_MIN_PORT,
  MCP_SERVER_RATE_LIMIT_MAX,
  normalizeMcpCustomTool
} from '../../../shared/mcpServer'
import { SQL_AUDIT_RULES } from '../../../shared/sqlAudit'
import { normalizeBackupTask } from '../../../shared/backupTasks'
import { normalizeDisabledSkills, normalizeSkillOverrides, isValidSkillName } from '../../../shared/skillOverrides'
import { PROXY_MODES, isHttpUrl, isProxyUrl } from '../../../shared/network'
import { NOTIFICATION_CHANNELS, NOTIFICATION_KEYS } from '../../../shared/notifications'
import { isValidClipboardHistoryLimit } from '../../../shared/clipboardSettings'
import { REDIS_MAX_SCAN_COUNT } from '../../../shared/redisClient'
import {
  TERMINAL_FONT_SIZES,
  TERMINAL_SCROLLBACK_OPTIONS,
  TERMINAL_THEME_MODES,
  normalizeTerminalColor
} from '../../../shared/terminalSettings'
import { isCustomProviderId } from '../../../shared/customProviders'
import { AI_MONTHLY_BUDGET_MAX } from '../../../shared/aiCost'
import { AI_LOCAL_COMPRESSION_MODES } from '../../../shared/aiLocal'
import { LOG_LEVEL_VALUES } from '../../../shared/logLevels'
import {
  AI_RETRY_ATTEMPTS_MAX,
  AI_RETRY_ATTEMPTS_MIN,
  AI_RETRY_BASE_DELAY_MAX,
  AI_RETRY_BASE_DELAY_MIN,
  MCP_GRANT_PATTERN,
  SCENARIO_MODEL_KEYS,
  TOOL_LOADING_MODES,
  TOOL_POLICIES,
  normalizeMcpToolGrants,
  normalizeToolAllowlist,
  normalizeToolGrants,
  parseScenarioModel
} from '../../../shared/aiBehavior'
import {
  DATABASE_AUDIT_MAX_MBS,
  DATABASE_DATE_FORMATS,
  DATABASE_EXPORT_DELIMITERS,
  DATABASE_EXPORT_ENCODINGS,
  DATABASE_EXPORT_ROWS,
  DATABASE_HISTORY_LIMITS,
  DATABASE_IMPORT_ENCODINGS,
  DATABASE_NULL_TEXTS,
  DATABASE_PAGE_SIZES,
  DATABASE_QUERY_LIMITS,
  DATABASE_QUERY_TIMEOUTS,
  DATABASE_REFRESH_INTERVALS,
  DATABASE_ROW_DENSITIES,
  DATABASE_TRANSFER_BATCH_SIZES
} from '../../../shared/databaseClient'
import {
  getToolByPath,
  isPinnableTool,
  PINNED_TOOLS_MAX,
  RECENT_TOOLS_LIMIT_MAX,
  RECENT_TOOLS_LIMIT_MIN
} from '../../../shared/navTools'
import { getDependentToolModules, getToolModuleById } from '../../../shared/toolModules/index.js'
import { isPluginModuleKey } from '../../../shared/pluginModules'
import { UPDATE_CHECK_INTERVALS } from '../../../shared/updater'
import { DATABASE_ENGINES } from '../../../shared/databaseEngines'

export const VALID_SHORTCUT_KEYS = [...ALL_SHORTCUT_KEYS]

const SQL_AUDIT_RULE_IDS = SQL_AUDIT_RULES.map((rule) => rule.id)

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function inRange(value, [min, max]: readonly [number, number]) {
  return Number.isFinite(value) && value >= min && value <= max
}

export function normalizeShortcuts(raw, defaults) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...defaults }
  const result: any = {}
  for (const key of VALID_SHORTCUT_KEYS) {
    if (typeof raw[key] === 'string') result[key] = raw[key]
  }
  return { ...defaults, ...result }
}

function validateApp(app) {
  if (!isPlainObject(app)) return t('app 必须是对象')
  if (app.auto_start !== undefined && typeof app.auto_start !== 'boolean') return t('app.auto_start 必须是布尔值')
  if (app.first_launch_done !== undefined && typeof app.first_launch_done !== 'boolean') {
    return t('app.first_launch_done 必须是布尔值')
  }
  if (app.close_action && !VALID_CLOSE_ACTIONS.includes(app.close_action)) return t('app.close_action 值不合法')
  if (
    app.recent_tools_limit !== undefined &&
    (!Number.isInteger(app.recent_tools_limit) ||
      app.recent_tools_limit < RECENT_TOOLS_LIMIT_MIN ||
      app.recent_tools_limit > RECENT_TOOLS_LIMIT_MAX)
  ) {
    return t('app.recent_tools_limit 值不合法')
  }
  if (app.onboarding_done !== undefined && typeof app.onboarding_done !== 'boolean') {
    return t('app.onboarding_done 必须是布尔值')
  }
  if (app.log_level !== undefined && !LOG_LEVEL_VALUES.includes(app.log_level)) {
    return t('app.log_level 值不合法')
  }
  if (app.cli_server_enabled !== undefined && typeof app.cli_server_enabled !== 'boolean') {
    return t('app.cli_server_enabled 必须是布尔值')
  }
  if (app.pinned_tools !== undefined) {
    if (!Array.isArray(app.pinned_tools)) return t('app.pinned_tools 必须是数组')
    if (app.pinned_tools.length > PINNED_TOOLS_MAX) {
      return t('app.pinned_tools 最多置顶 {p0} 个工具', { p0: PINNED_TOOLS_MAX })
    }
    for (const path of app.pinned_tools) {
      if (typeof path !== 'string' || !isPinnableTool(getToolByPath(path))) {
        return t('app.pinned_tools 包含无效工具路径')
      }
    }
  }
  if (app.disabled_modules !== undefined) {
    if (!Array.isArray(app.disabled_modules)) return t('app.disabled_modules 必须是数组')
    const disabled = new Set<string>()
    for (const id of app.disabled_modules) {
      if (typeof id !== 'string') return t('app.disabled_modules 包含无效模块标识')
      const module = getToolModuleById(id)
      if (!module) return t('app.disabled_modules 包含未知模块：{p0}', { p0: id })
      if (module.core) return t('核心模块不可禁用：{p0}', { p0: id })
      if (disabled.has(id)) return t('app.disabled_modules 包含重复模块：{p0}', { p0: id })
      disabled.add(id)
    }
    for (const id of disabled) {
      for (const dependent of getDependentToolModules(id)) {
        if (!disabled.has(dependent.id)) {
          return t('禁用模块 {p0} 会导致依赖它的模块 {p1} 不可用', { p0: id, p1: dependent.id })
        }
      }
    }
  }
  if (app.disabled_plugin_modules !== undefined) {
    if (!Array.isArray(app.disabled_plugin_modules)) return t('app.disabled_plugin_modules 必须是数组')
    const disabled = new Set<string>()
    for (const id of app.disabled_plugin_modules) {
      if (typeof id !== 'string' || !isPluginModuleKey(id)) {
        return t('app.disabled_plugin_modules 包含无效模块标识')
      }
      const key = id.trim().toLowerCase()
      if (disabled.has(key)) return t('app.disabled_plugin_modules 包含重复模块：{p0}', { p0: key })
      disabled.add(key)
    }
  }
  if (app.shortcuts !== undefined) {
    if (!isPlainObject(app.shortcuts)) return t('app.shortcuts 必须是对象')
    for (const key of Object.keys(app.shortcuts)) {
      if (!VALID_SHORTCUT_KEYS.includes(key)) return t('app.shortcuts.{p0} 不是有效的快捷键配置项', { p0: key })
      if (typeof app.shortcuts[key] !== 'string') return t('app.shortcuts.{p0} 必须是字符串', { p0: key })
    }
  }
  return null
}

function validateAppearance(appearance) {
  if (!isPlainObject(appearance)) return t('appearance 必须是对象')
  if (appearance.theme !== undefined && !VALID_THEMES.includes(appearance.theme)) return t('appearance.theme 值不合法')
  if (appearance.theme_style !== undefined && !VALID_THEME_STYLES.includes(appearance.theme_style)) {
    return t('appearance.theme_style 值不合法')
  }
  if (appearance.font_size !== undefined && !VALID_FONT_SIZES.includes(appearance.font_size)) {
    return t('appearance.font_size 值不合法')
  }
  if (appearance.font_family !== undefined && !VALID_FONT_FAMILIES.includes(appearance.font_family)) {
    return t('appearance.font_family 值不合法')
  }
  if (appearance.content_width !== undefined && !VALID_CONTENT_WIDTHS.includes(appearance.content_width)) {
    return t('appearance.content_width 值不合法')
  }
  if (appearance.background_image !== undefined && typeof appearance.background_image !== 'string') {
    return t('appearance.background_image 必须是字符串')
  }
  if (appearance.background_size !== undefined && !VALID_BACKGROUND_SIZES.includes(appearance.background_size)) {
    return t('appearance.background_size 值不合法')
  }
  if (
    appearance.background_opacity !== undefined &&
    !inRange(appearance.background_opacity, BACKGROUND_OPACITY_RANGE)
  ) {
    return t('appearance.background_opacity 超出范围')
  }
  if (appearance.background_blur !== undefined && !inRange(appearance.background_blur, BACKGROUND_BLUR_RANGE)) {
    return t('appearance.background_blur 超出范围')
  }
  if (appearance.language !== undefined && !LOCALE_VALUES.includes(appearance.language)) {
    return t('appearance.language 值不合法')
  }
  return null
}

function validateUpdate(update) {
  if (!isPlainObject(update)) return t('update 必须是对象')
  if (update.auto_update !== undefined && typeof update.auto_update !== 'boolean') {
    return t('update.auto_update 必须是布尔值')
  }
  if (update.check_interval !== undefined && !UPDATE_CHECK_INTERVALS.includes(update.check_interval)) {
    return t('update.check_interval 值不合法')
  }
  if (update.skip_version !== undefined && typeof update.skip_version !== 'string') {
    return t('update.skip_version 必须是字符串')
  }
  return null
}

function validateNetwork(network) {
  if (!isPlainObject(network)) return t('network 必须是对象')
  if (network.proxy !== undefined) {
    const proxy = network.proxy
    if (!isPlainObject(proxy)) return t('network.proxy 必须是对象')
    if (proxy.mode !== undefined && !PROXY_MODES.includes(proxy.mode)) return t('network.proxy.mode 值不合法')
    if (proxy.url !== undefined && typeof proxy.url !== 'string') return t('network.proxy.url 必须是字符串')
    if (proxy.bypass !== undefined && typeof proxy.bypass !== 'string') return t('network.proxy.bypass 必须是字符串')
    if (proxy.mode === 'manual' && (!proxy.url || !proxy.url.trim())) {
      return t('network.proxy.mode 为手动时必须填写代理地址')
    }
    if (proxy.url && proxy.url.trim() && !isProxyUrl(proxy.url.trim())) {
      return t('network.proxy.url 必须是有效的 http(s) 或 socks5 地址')
    }
  }
  if (network.market_sources !== undefined) {
    const sources = network.market_sources
    if (!isPlainObject(sources)) return t('network.market_sources 必须是对象')
    for (const [key, value] of Object.entries(sources)) {
      if (key !== 'clawhub' && key !== 'mcp_registry' && key !== 'update_feed') {
        return t('network.market_sources.{p0} 不是有效的配置项', { p0: key })
      }
      if (typeof value !== 'string') return t('network.market_sources.{p0} 必须是字符串', { p0: key })
      if (value.trim() && !isHttpUrl(value.trim()))
        return t('network.market_sources.{p0} 必须是有效的 http(s) 地址', { p0: key })
    }
  }
  return null
}

function validateDatabase(database) {
  if (!isPlainObject(database)) return t('database 必须是对象')
  if (database.safe_mode !== undefined && typeof database.safe_mode !== 'boolean') {
    return t('database.safe_mode 必须是布尔值')
  }
  if (database.page_size !== undefined && !DATABASE_PAGE_SIZES.includes(database.page_size)) {
    return t('database.page_size 值不合法')
  }
  if (database.refresh_interval !== undefined && !DATABASE_REFRESH_INTERVALS.includes(database.refresh_interval)) {
    return t('database.refresh_interval 值不合法')
  }
  if (
    database.transfer_batch_size !== undefined &&
    !DATABASE_TRANSFER_BATCH_SIZES.includes(database.transfer_batch_size)
  ) {
    return t('database.transfer_batch_size 值不合法')
  }
  if (database.history_limit !== undefined && !DATABASE_HISTORY_LIMITS.includes(database.history_limit)) {
    return t('database.history_limit 值不合法')
  }
  if (database.query_timeout !== undefined && !DATABASE_QUERY_TIMEOUTS.includes(database.query_timeout)) {
    return t('database.query_timeout 值不合法')
  }
  if (database.query_limit_rows !== undefined && !DATABASE_QUERY_LIMITS.includes(database.query_limit_rows)) {
    return t('database.query_limit_rows 值不合法')
  }
  if (database.export_default_rows !== undefined && !DATABASE_EXPORT_ROWS.includes(database.export_default_rows)) {
    return t('database.export_default_rows 值不合法')
  }
  if (database.audit_max_mb !== undefined && !DATABASE_AUDIT_MAX_MBS.includes(database.audit_max_mb)) {
    return t('database.audit_max_mb 值不合法')
  }
  if (database.null_text !== undefined && !DATABASE_NULL_TEXTS.includes(database.null_text)) {
    return t('database.null_text 值不合法')
  }
  if (database.date_format !== undefined && !DATABASE_DATE_FORMATS.includes(database.date_format)) {
    return t('database.date_format 值不合法')
  }
  if (database.row_density !== undefined && !DATABASE_ROW_DENSITIES.includes(database.row_density)) {
    return t('database.row_density 值不合法')
  }
  if (database.export_delimiter !== undefined && !DATABASE_EXPORT_DELIMITERS.includes(database.export_delimiter)) {
    return t('database.export_delimiter 值不合法')
  }
  if (database.export_encoding !== undefined && !DATABASE_EXPORT_ENCODINGS.includes(database.export_encoding)) {
    return t('database.export_encoding 值不合法')
  }
  if (database.import_encoding !== undefined && !DATABASE_IMPORT_ENCODINGS.includes(database.import_encoding)) {
    return t('database.import_encoding 值不合法')
  }
  for (const key of [
    'query_auto_limit',
    'default_readonly',
    'auto_reconnect',
    'pause_polling_hidden',
    'export_header',
    'import_transaction',
    'stop_on_error',
    'exact_count'
  ]) {
    if (database[key] !== undefined && typeof database[key] !== 'boolean') {
      return t('database.{p0} 必须是布尔值', { p0: key })
    }
  }
  if (database.audit !== undefined) {
    const audit = database.audit
    if (!isPlainObject(audit)) return t('database.audit 必须是对象')
    if (audit.enabled !== undefined && typeof audit.enabled !== 'boolean') {
      return t('database.audit.enabled 必须是布尔值')
    }
    if (audit.strict !== undefined && typeof audit.strict !== 'boolean') {
      return t('database.audit.strict 必须是布尔值')
    }
    if (audit.rules !== undefined) {
      if (!isPlainObject(audit.rules)) return t('database.audit.rules 必须是对象')
      for (const [ruleId, enabled] of Object.entries(audit.rules)) {
        if (!SQL_AUDIT_RULE_IDS.includes(ruleId))
          return t('database.audit.rules.{p0} 不是有效的审核规则', { p0: ruleId })
        if (typeof enabled !== 'boolean') return t('database.audit.rules.{p0} 必须是布尔值', { p0: ruleId })
      }
    }
  }
  if (database.operation_log_enabled !== undefined && typeof database.operation_log_enabled !== 'boolean') {
    return t('database.operation_log_enabled 必须是布尔值')
  }
  if (database.backup_tasks !== undefined) {
    if (!Array.isArray(database.backup_tasks)) return t('database.backup_tasks 必须是数组')
    const ids = new Set<any>()
    for (const item of database.backup_tasks) {
      if (!isPlainObject(item)) return t('database.backup_tasks 中的每项必须是对象')
      const task = normalizeBackupTask(item)
      if (!task.id) return t('database.backup_tasks 中的任务缺少 id')
      if (!task.name) return t('database.backup_tasks 中的任务缺少名称')
      if (ids.has(task.id)) return t('database.backup_tasks 任务 id 重复：{p0}', { p0: task.id })
      ids.add(task.id)
    }
  }
  if (database.transfer_tasks !== undefined && !Array.isArray(database.transfer_tasks)) {
    return t('database.transfer_tasks 必须是数组')
  }
  if (database.connections !== undefined) {
    if (!Array.isArray(database.connections)) return t('database.connections 必须是数组')
    for (const conn of database.connections) {
      if (!isPlainObject(conn)) return t('database.connections 中的每项必须是对象')
    }
    const names = new Set<any>()
    for (const conn of database.connections) {
      if (typeof conn.name !== 'string' || !conn.name.trim()) return t('database.connections 中的连接缺少名称')
      if (names.has(conn.name)) return t('database.connections 连接名重复：{p0}', { p0: conn.name })
      names.add(conn.name)
      if (conn.engine !== undefined && !DATABASE_ENGINES.includes(conn.engine)) {
        return t('database.connections.{p0} 的数据库类型不合法', { p0: conn.name })
      }
      if (conn.engine === 'sqlite') {
        if (typeof conn.filePath !== 'string' || !conn.filePath.trim()) {
          return t('database.connections.{p0} 缺少 SQLite 文件路径', { p0: conn.name })
        }
        if (conn.host) return t('database.connections.{p0} 的 SQLite 连接不能填写主机', { p0: conn.name })
      }
    }
  }
  if (database.connection_groups !== undefined) {
    if (!Array.isArray(database.connection_groups)) return t('database.connection_groups 必须是数组')
    const groups = new Set<any>()
    for (const name of database.connection_groups) {
      if (typeof name !== 'string' || !name.trim()) return t('database.connection_groups 中的每项必须是非空字符串')
      if (groups.has(name)) return t('database.connection_groups 分组名重复：{p0}', { p0: name })
      groups.add(name)
    }
  }
  if (database.editor !== undefined) {
    const editor = database.editor
    if (!isPlainObject(editor)) return t('database.editor 必须是对象')
    if (editor.theme !== undefined && !DATABASE_EDITOR_THEMES.includes(editor.theme)) {
      return t('database.editor.theme 值不合法')
    }
    for (const key of DATABASE_EDITOR_BOOLEAN_KEYS) {
      if (editor[key] !== undefined && typeof editor[key] !== 'boolean') {
        return t('database.editor.{p0} 必须是布尔值', { p0: key })
      }
    }
    if (editor.font_size !== undefined && !DATABASE_EDITOR_FONT_SIZES.includes(editor.font_size)) {
      return t('database.editor.font_size 值不合法')
    }
    if (editor.tab_size !== undefined && !DATABASE_EDITOR_TAB_SIZES.includes(editor.tab_size)) {
      return t('database.editor.tab_size 值不合法')
    }
  }
  return null
}

function validateSqlGenerator(sqlGenerator) {
  if (!isPlainObject(sqlGenerator)) return t('sql_generator 必须是对象')
  if (typeof sqlGenerator.base_path !== 'string') return t('sql_generator.base_path 必须是字符串')
  if (!isPlainObject(sqlGenerator.developer)) return t('sql_generator.developer 必须是对象')
  if (typeof sqlGenerator.developer.ch_name !== 'string') return t('sql_generator.developer.ch_name 必须是字符串')
  if (typeof sqlGenerator.developer.en_name !== 'string') return t('sql_generator.developer.en_name 必须是字符串')
  if (sqlGenerator.text_edit_app !== undefined && typeof sqlGenerator.text_edit_app !== 'string') {
    return t('sql_generator.text_edit_app 必须是字符串')
  }
  if (sqlGenerator.databases !== undefined) {
    if (!Array.isArray(sqlGenerator.databases)) return t('sql_generator.databases 必须是数组')
    for (const name of sqlGenerator.databases) {
      if (typeof name !== 'string') return t('sql_generator.databases 中的每项必须是字符串')
    }
  }
  if (sqlGenerator.script_types !== undefined) {
    if (!Array.isArray(sqlGenerator.script_types)) return t('sql_generator.script_types 必须是数组')
    for (const item of sqlGenerator.script_types) {
      if (!isPlainObject(item)) return t('sql_generator.script_types 中的每项必须是对象')
      if (typeof item.name !== 'string') return t('sql_generator.script_types.name 必须是字符串')
      if (item.description !== undefined && typeof item.description !== 'string') {
        return t('sql_generator.script_types.description 必须是字符串')
      }
    }
  }
  return null
}

function validateFileManager(fileManager) {
  if (fileManager === undefined) return null
  if (!isPlainObject(fileManager)) return t('file_manager 必须是对象')
  if (fileManager.root_path !== undefined && typeof fileManager.root_path !== 'string') {
    return t('file_manager.root_path 必须是字符串')
  }
  return null
}

function validateAiModels(models) {
  if (!isPlainObject(models)) return t('ai.models 必须是对象')
  for (const [type, entry] of Object.entries(models)) {
    if (!isPlainObject(entry)) return t('ai.models.{p0} 必须是对象', { p0: type })
    const item: any = entry
    if (item.default !== undefined && typeof item.default !== 'string') {
      return t('ai.models.{p0}.default 必须是字符串', { p0: type })
    }
    if (item.models !== undefined) {
      if (!Array.isArray(item.models)) return t('ai.models.{p0}.models 必须是数组', { p0: type })
      for (const model of item.models) {
        if (!isPlainObject(model)) return t('ai.models.{p0}.models 中的每项必须是对象', { p0: type })
        if (typeof model.id !== 'string' || !model.id.trim())
          return t('ai.models.{p0}.models.id 必须是非空字符串', { p0: type })
        if (model.name !== undefined && typeof model.name !== 'string') {
          return t('ai.models.{p0}.models.name 必须是字符串', { p0: type })
        }
        if (model.contextWindow !== undefined) {
          if (!Number.isFinite(model.contextWindow) || model.contextWindow <= 0) {
            return t('ai.models.{p0}.models.contextWindow 必须是正数', { p0: type })
          }
        }
        if (model.maxOutput !== undefined) {
          if (!Number.isFinite(model.maxOutput) || model.maxOutput <= 0) {
            return t('ai.models.{p0}.models.maxOutput 必须是正数', { p0: type })
          }
        }
        if (model.inputTypes !== undefined) {
          if (!Array.isArray(model.inputTypes)) return t('ai.models.{p0}.models.inputTypes 必须是数组', { p0: type })
          for (const inputType of model.inputTypes) {
            if (inputType !== 'text' && inputType !== 'image') {
              return t('ai.models.{p0}.models.inputTypes 值不合法', { p0: type })
            }
          }
        }
        for (const key of ['inputPrice', 'outputPrice']) {
          if (model[key] === undefined) continue
          if (typeof model[key] !== 'number' || !Number.isFinite(model[key]) || model[key] < 0) {
            return t('ai.models.{p0}.models.{p1} 必须是非负数字', { p0: type, p1: key })
          }
        }
      }
    }
  }
  return null
}

function validateAi(ai) {
  if (!isPlainObject(ai)) return t('ai 必须是对象')
  if (ai.provider !== undefined && typeof ai.provider !== 'string') return t('ai.provider 必须是字符串')
  if (ai.keys !== undefined) {
    if (!isPlainObject(ai.keys)) return t('ai.keys 必须是对象')
    for (const [name, value] of Object.entries(ai.keys)) {
      if (typeof value !== 'string') return t('ai.keys.{p0} 必须是字符串', { p0: name })
    }
  }
  if (ai.base_urls !== undefined) {
    if (!isPlainObject(ai.base_urls)) return t('ai.base_urls 必须是对象')
    for (const [type, value] of Object.entries(ai.base_urls)) {
      if (typeof value !== 'string') return t('ai.base_urls.{p0} 必须是字符串', { p0: type })
      if (value.trim() && !isHttpUrl(value.trim()))
        return t('ai.base_urls.{p0} 必须是有效的 http(s) 地址', { p0: type })
    }
  }
  if (ai.models !== undefined) {
    const error = validateAiModels(ai.models)
    if (error) return error
  }
  if (ai.custom_providers !== undefined) {
    if (!Array.isArray(ai.custom_providers)) return t('ai.custom_providers 必须是数组')
    for (const item of ai.custom_providers) {
      if (!isPlainObject(item)) return t('ai.custom_providers 中的每项必须是对象')
      if (!isCustomProviderId(item.id)) return t('ai.custom_providers.id 必须以 custom_ 开头')
      if (item.name !== undefined && typeof item.name !== 'string') {
        return t('ai.custom_providers.name 必须是字符串')
      }
    }
  }
  if (ai.fallback !== undefined) {
    const fallback = ai.fallback
    if (!isPlainObject(fallback)) return t('ai.fallback 必须是对象')
    if (fallback.enabled !== undefined && typeof fallback.enabled !== 'boolean') {
      return t('ai.fallback.enabled 必须是布尔值')
    }
    if (fallback.models !== undefined) {
      if (!Array.isArray(fallback.models)) return t('ai.fallback.models 必须是数组')
      for (const item of fallback.models) {
        if (typeof item !== 'string' || !item.trim()) return t('ai.fallback.models 每项必须是非空字符串')
        const separator = item.indexOf(':')
        if (separator <= 0 || separator === item.trim().length - 1) {
          return t('ai.fallback.models 每项格式应为 provider:model')
        }
      }
    }
  }
  if (ai.persona !== undefined && typeof ai.persona !== 'string') return t('ai.persona 必须是字符串')
  if (ai.temperature !== undefined && ai.temperature !== null) {
    if (typeof ai.temperature !== 'number' || !Number.isFinite(ai.temperature)) {
      return t('ai.temperature 必须是数字或 null')
    }
    if (ai.temperature < 0 || ai.temperature > 2) return t('ai.temperature 必须在 0 到 2 之间')
  }
  if (ai.timeout !== undefined) {
    if (!Number.isInteger(ai.timeout) || ai.timeout < 10 || ai.timeout > 600) {
      return t('ai.timeout 必须是 10 到 600 之间的整数（秒）')
    }
  }
  if (ai.connection_timeout !== undefined) {
    if (!Number.isInteger(ai.connection_timeout) || ai.connection_timeout < 1 || ai.connection_timeout > 600) {
      return t('ai.connection_timeout 必须是 1 到 600 之间的整数（秒）')
    }
  }
  if (ai.retry !== undefined) {
    if (!ai.retry || typeof ai.retry !== 'object' || Array.isArray(ai.retry)) {
      return t('ai.retry 必须是对象')
    }
    if (ai.retry.attempts !== undefined) {
      const attempts = ai.retry.attempts
      if (!Number.isInteger(attempts) || attempts < AI_RETRY_ATTEMPTS_MIN || attempts > AI_RETRY_ATTEMPTS_MAX) {
        return t('ai.retry.attempts 必须是 {p0} 到 {p1} 之间的整数', {
          p0: AI_RETRY_ATTEMPTS_MIN,
          p1: AI_RETRY_ATTEMPTS_MAX
        })
      }
    }
    if (ai.retry.base_delay_ms !== undefined) {
      const delay = ai.retry.base_delay_ms
      if (!Number.isInteger(delay) || delay < AI_RETRY_BASE_DELAY_MIN || delay > AI_RETRY_BASE_DELAY_MAX) {
        return t('ai.retry.base_delay_ms 必须是 {p0} 到 {p1} 之间的整数（毫秒）', {
          p0: AI_RETRY_BASE_DELAY_MIN,
          p1: AI_RETRY_BASE_DELAY_MAX
        })
      }
    }
  }
  if (ai.monthly_budget !== undefined) {
    if (typeof ai.monthly_budget !== 'number' || !Number.isFinite(ai.monthly_budget) || ai.monthly_budget < 0) {
      return t('ai.monthly_budget 必须是非负数字（美元）')
    }
    if (ai.monthly_budget > AI_MONTHLY_BUDGET_MAX) {
      return t('ai.monthly_budget 不能超过 {p0}', { p0: AI_MONTHLY_BUDGET_MAX })
    }
  }
  for (const [path, value, min, max, label] of [
    ['ai.context.compress_threshold', ai.context?.compress_threshold, 50, 90, t('上下文压缩触发百分比')],
    ['ai.context.keep_recent', ai.context?.keep_recent, 4, 12, t('压缩后保留消息数')],
    ['ai.attachments.max_count', ai.attachments?.max_count, 1, 20, t('附件数量上限')],
    ['ai.attachments.max_image_mb', ai.attachments?.max_image_mb, 1, 50, t('图片附件大小上限（MB）')],
    ['ai.attachments.max_text_kb', ai.attachments?.max_text_kb, 32, 4096, t('文本附件大小上限（KB）')],
    ['ai.agent.max_iterations', ai.agent?.max_iterations, 3, 30, t('Agent 最大执行轮次')],
    ['ai.agent.timeout_min', ai.agent?.timeout_min, 1, 30, t('Agent 单任务时长上限（分钟）')],
    ['ai.agent.max_plan_steps', ai.agent?.max_plan_steps, 3, 12, t('计划步骤上限')],
    ['ai.agent.max_parallel_tools', ai.agent?.max_parallel_tools, 1, 8, t('并行工具调用数')],
    ['ai.tool_result.max_kb', ai.tool_result?.max_kb, 4, 64, t('单个工具结果预算（KB）')],
    ['ai.tool_result.run_kb', ai.tool_result?.run_kb, 32, 512, t('单次运行工具结果预算（KB）')],
    ['ai.tool_result.retention_days', ai.tool_result?.retention_days, 1, 30, t('工具结果保留天数')]
  ]) {
    if (value === undefined) continue
    if (!Number.isInteger(value) || value < min || value > max) {
      return t('{path} 必须是 {min} 到 {max} 之间的整数（{label}）', { path, min, max, label: t(label) })
    }
  }
  if (ai.agent?.scenario_models !== undefined) {
    const scenarioModels = ai.agent.scenario_models
    if (!isPlainObject(scenarioModels)) return t('ai.agent.scenario_models 必须是对象')
    for (const key of SCENARIO_MODEL_KEYS) {
      const value = scenarioModels[key]
      if (value === undefined) continue
      if (typeof value !== 'string') return t('ai.agent.scenario_models.{p0} 必须是字符串', { p0: key })
      if (value.trim() && !parseScenarioModel(value)) {
        return t('ai.agent.scenario_models.{p0} 格式应为 provider:model', { p0: key })
      }
    }
  }
  if (ai.agent?.tool_policy !== undefined && !TOOL_POLICIES.includes(ai.agent.tool_policy)) {
    return t('ai.agent.tool_policy 值不合法')
  }
  if (ai.agent?.chat_only !== undefined && typeof ai.agent.chat_only !== 'boolean') {
    return t('ai.agent.chat_only 必须是布尔值')
  }
  if (ai.agent?.tool_loading !== undefined && !TOOL_LOADING_MODES.includes(ai.agent.tool_loading)) {
    return t('ai.agent.tool_loading 值不合法')
  }
  if (ai.agent?.tool_allowlist !== undefined) {
    const allowlist = ai.agent.tool_allowlist
    if (!Array.isArray(allowlist)) return t('ai.agent.tool_allowlist 必须是数组')
    for (const name of allowlist) {
      if (typeof name !== 'string' || !name.trim()) return t('ai.agent.tool_allowlist 中的每项必须是非空字符串')
    }
    if (normalizeToolAllowlist(allowlist).length !== allowlist.length) {
      return t('ai.agent.tool_allowlist 中存在重复或无效的工具名')
    }
  }
  if (ai.agent?.mcp_tool_grants !== undefined) {
    const grants = ai.agent.mcp_tool_grants
    if (!Array.isArray(grants)) return t('ai.agent.mcp_tool_grants 必须是数组')
    for (const key of grants) {
      if (typeof key !== 'string' || !MCP_GRANT_PATTERN.test(key.trim())) {
        return t('ai.agent.mcp_tool_grants 每项格式应为 mcp:server:tool')
      }
    }
    if (normalizeMcpToolGrants(grants).length !== grants.length) {
      return t('ai.agent.mcp_tool_grants 中存在重复或无效的授权项')
    }
  }
  if (ai.agent?.tool_grants !== undefined) {
    const grants = ai.agent.tool_grants
    if (!Array.isArray(grants)) return t('ai.agent.tool_grants 必须是数组')
    if (normalizeToolGrants(grants).length !== grants.length) {
      return t('ai.agent.tool_grants 中存在重复或无效的授权项')
    }
  }
  if (ai.local !== undefined) {
    if (!isPlainObject(ai.local)) return t('ai.local 必须是对象')
    if (ai.local.pure_mode !== undefined && typeof ai.local.pure_mode !== 'boolean') {
      return t('ai.local.pure_mode 必须是布尔值')
    }
    if (ai.local.compression !== undefined && !AI_LOCAL_COMPRESSION_MODES.includes(ai.local.compression)) {
      return t('ai.local.compression 值不合法')
    }
    for (const [field, pathLabel] of [
      ['allow_tools', 'ai.local.allow_tools'],
      ['block_tools', 'ai.local.block_tools']
    ]) {
      const list = ai.local[field]
      if (list === undefined) continue
      if (!Array.isArray(list)) return t('{path} 必须是数组', { path: pathLabel })
      for (const name of list) {
        if (typeof name !== 'string' || !name.trim()) {
          return t('{path} 中的每项必须是非空字符串', { path: pathLabel })
        }
      }
      if (normalizeToolAllowlist(list).length !== list.length) {
        return t('{path} 中存在重复或无效的工具名', { path: pathLabel })
      }
    }
  }
  return null
}

function validateExtensions(extensions) {
  if (!isPlainObject(extensions)) return t('extensions 必须是对象')
  if (extensions.mcp_servers !== undefined) {
    if (!Array.isArray(extensions.mcp_servers)) return t('extensions.mcp_servers 必须是数组')
    const seen = new Set<any>()
    for (const server of extensions.mcp_servers) {
      const normalized = normalizeMcpServer(server)
      if (!normalized) {
        return t(
          'extensions.mcp_servers 中存在无效配置（服务名仅允许小写字母、数字和连字符；stdio 需要启动命令，HTTP/SSE 需要 http(s) 地址）'
        )
      }
      if (seen.has(normalized.name)) return t('extensions.mcp_servers 服务名重复：{p0}', { p0: normalized.name })
      seen.add(normalized.name)
    }
  }
  if (extensions.mcp_server !== undefined) {
    const raw = extensions.mcp_server
    if (!isPlainObject(raw)) return t('extensions.mcp_server 必须是对象')
    for (const field of [
      'enabled',
      'progressive_discovery',
      'audit_log',
      'mask_pii',
      'allow_write',
      'allow_destructive'
    ]) {
      if (raw[field] !== undefined && typeof raw[field] !== 'boolean') {
        return t('extensions.mcp_server.{p0} 必须是布尔值', { p0: field })
      }
    }
    if (raw.port !== undefined) {
      if (!Number.isInteger(raw.port) || raw.port < MCP_SERVER_MIN_PORT || raw.port > MCP_SERVER_MAX_PORT) {
        return t('extensions.mcp_server.port 必须是 {min} 到 {max} 之间的整数', {
          min: MCP_SERVER_MIN_PORT,
          max: MCP_SERVER_MAX_PORT
        })
      }
    }
    if (raw.rate_limit_per_min !== undefined) {
      if (
        !Number.isInteger(raw.rate_limit_per_min) ||
        raw.rate_limit_per_min < 0 ||
        raw.rate_limit_per_min > MCP_SERVER_RATE_LIMIT_MAX
      ) {
        return t('extensions.mcp_server.rate_limit_per_min 必须是 0 到 {max} 之间的整数', {
          max: MCP_SERVER_RATE_LIMIT_MAX
        })
      }
    }
    if (raw.allowed_tools !== undefined) {
      if (!Array.isArray(raw.allowed_tools)) return t('extensions.mcp_server.allowed_tools 必须是数组')
      const seenAllowed = new Set<any>()
      for (const name of raw.allowed_tools) {
        if (typeof name !== 'string' || !name.trim()) {
          return t('extensions.mcp_server.allowed_tools 中的每项必须是非空字符串')
        }
        if (seenAllowed.has(name.trim())) {
          return t('extensions.mcp_server.allowed_tools 中存在重复的工具名：{p0}', { p0: name.trim() })
        }
        seenAllowed.add(name.trim())
      }
    }
    if (raw.custom_tools !== undefined) {
      if (!Array.isArray(raw.custom_tools)) return t('extensions.mcp_server.custom_tools 必须是数组')
      if (raw.custom_tools.length > MCP_SERVER_MAX_CUSTOM_TOOLS) {
        return t('extensions.mcp_server.custom_tools 最多允许 {max} 个工具', { max: MCP_SERVER_MAX_CUSTOM_TOOLS })
      }
      const seenTools = new Set<any>()
      for (const item of raw.custom_tools) {
        const normalized = normalizeMcpCustomTool(item, seenTools.size + 1)
        if (!normalized) {
          return t(
            'extensions.mcp_server.custom_tools 中存在无效配置（需要 skill，name 仅允许小写字母、数字、下划线且不能与内置工具重名）'
          )
        }
        if (seenTools.has(normalized.name)) {
          return t('extensions.mcp_server.custom_tools 工具名重复：{p0}', { p0: normalized.name })
        }
        seenTools.add(normalized.name)
      }
    }
  }
  if (extensions.disabled_skills !== undefined) {
    if (!Array.isArray(extensions.disabled_skills)) return t('extensions.disabled_skills 必须是数组')
    for (const name of extensions.disabled_skills) {
      if (!isValidSkillName(name)) return t('extensions.disabled_skills 中存在无效技能名：{p0}', { p0: name })
    }
    if (normalizeDisabledSkills(extensions.disabled_skills).length !== extensions.disabled_skills.length) {
      return t('extensions.disabled_skills 中存在重复或无效的技能名')
    }
  }
  if (extensions.skill_overrides !== undefined) {
    const overrides = extensions.skill_overrides
    if (!isPlainObject(overrides)) return t('extensions.skill_overrides 必须是对象')
    for (const [name, value] of Object.entries(overrides)) {
      if (!isValidSkillName(name)) return t('extensions.skill_overrides.{p0} 不是有效的技能名', { p0: name })
      if (!isPlainObject(value)) return t('extensions.skill_overrides.{p0} 必须是对象', { p0: name })
      const meta: any = value
      if (meta.description !== undefined && typeof meta.description !== 'string') {
        return t('extensions.skill_overrides.{p0}.description 必须是字符串', { p0: name })
      }
    }
    if (Object.keys(normalizeSkillOverrides(overrides)).length === 0 && Object.keys(overrides).length > 0) {
      return t('extensions.skill_overrides 中没有有效的描述覆盖')
    }
  }
  return null
}

function validateNotifications(notifications) {
  if (!isPlainObject(notifications)) return t('notifications 必须是对象')
  for (const [key, value] of Object.entries(notifications)) {
    if (!NOTIFICATION_KEYS.includes(key)) return t('notifications.{p0} 不是有效的通知项', { p0: key })
    if (typeof value !== 'boolean' && !NOTIFICATION_CHANNELS.includes(value as string)) {
      return t('notifications.{p0} 必须是布尔值或通知方式', { p0: key })
    }
  }
  return null
}

function validateRedis(redis) {
  if (!isPlainObject(redis)) return t('redis 必须是对象')
  if (redis.scan_count !== undefined) {
    const count = Number(redis.scan_count)
    if (!Number.isInteger(count) || count < 10 || count > REDIS_MAX_SCAN_COUNT) {
      return t('redis.scan_count 值不合法')
    }
  }
  if (redis.connections !== undefined) {
    if (!Array.isArray(redis.connections)) return t('redis.connections 必须是数组')
    for (const connection of redis.connections) {
      if (!isPlainObject(connection)) return t('redis.connections 中存在无效项')
      if (!connection.name || typeof connection.name !== 'string') return t('redis 连接必须填写名称')
      if (connection.port !== undefined) {
        const port = Number(connection.port)
        if (!Number.isInteger(port) || port <= 0 || port > 65535) return t('redis 连接端口值不合法')
      }
      if (connection.db !== undefined) {
        const db = Number(connection.db)
        if (!Number.isInteger(db) || db < 0 || db > 255) return t('redis 连接库号值不合法')
      }
    }
  }
  return null
}

function validateTerminal(terminal) {
  if (!isPlainObject(terminal)) return t('terminal 必须是对象')
  if (terminal.shell !== undefined && typeof terminal.shell !== 'string') {
    return t('terminal.shell 必须是字符串')
  }
  if (terminal.font_size !== undefined && !TERMINAL_FONT_SIZES.includes(terminal.font_size)) {
    return t('terminal.font_size 值不合法')
  }
  if (terminal.scrollback !== undefined && !TERMINAL_SCROLLBACK_OPTIONS.includes(terminal.scrollback)) {
    return t('terminal.scrollback 值不合法')
  }
  if (terminal.theme_mode !== undefined && !TERMINAL_THEME_MODES.includes(terminal.theme_mode)) {
    return t('terminal.theme_mode 值不合法')
  }
  if (terminal.background !== undefined && terminal.background !== '' && !normalizeTerminalColor(terminal.background)) {
    return t('terminal.background 值不合法')
  }
  for (const key of ['cursor_blink', 'copy_on_select']) {
    if (terminal[key] !== undefined && typeof terminal[key] !== 'boolean') {
      return t('terminal.{p0} 必须是布尔值', { p0: key })
    }
  }
  return null
}

function validateClipboardHistory(history) {
  if (!isPlainObject(history)) return t('clipboard_history 必须是对象')
  if (history.persist !== undefined && typeof history.persist !== 'boolean') {
    return t('clipboard_history.persist 必须是布尔值')
  }
  if (history.max_entries !== undefined && !isValidClipboardHistoryLimit(history.max_entries)) {
    return t('clipboard_history.max_entries 值不合法')
  }
  return null
}

export function validateConfig(cfg) {
  if (!isPlainObject(cfg)) return t('配置不是有效对象')
  if (cfg.config_version !== undefined && (!Number.isInteger(cfg.config_version) || cfg.config_version < 1)) {
    return t('config_version 必须是正整数')
  }
  for (const validate of [
    () => validateApp(cfg.app),
    () => validateAppearance(cfg.appearance),
    () => validateUpdate(cfg.update),
    () => validateNetwork(cfg.network),
    () => validateDatabase(cfg.database),
    () => validateRedis(cfg.redis),
    () => validateTerminal(cfg.terminal),
    () => validateSqlGenerator(cfg.sql_generator),
    () => validateFileManager(cfg.file_manager),
    () => validateAi(cfg.ai),
    () => validateExtensions(cfg.extensions),
    () => validateNotifications(cfg.notifications),
    () => validateClipboardHistory(cfg.clipboard_history)
  ]) {
    const error = validate()
    if (error) return error
  }
  if (cfg.memory !== undefined) {
    if (!isPlainObject(cfg.memory)) return t('memory 必须是对象')
    if (cfg.memory.auto_capture !== undefined && typeof cfg.memory.auto_capture !== 'boolean') {
      return t('memory.auto_capture 必须是布尔值')
    }
    if (cfg.memory.local_embedding !== undefined && typeof cfg.memory.local_embedding !== 'boolean') {
      return t('memory.local_embedding 必须是布尔值')
    }
  }
  if (cfg.image_hosting !== undefined && !isPlainObject(cfg.image_hosting)) {
    return t('image_hosting 必须是对象')
  }
  return null
}
