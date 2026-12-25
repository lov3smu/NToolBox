import { DEFAULT_MARKET_SOURCES, DEFAULT_PROXY_BYPASS } from '@shared/network'
import { DEFAULT_SQL_AUDIT_RULES, SQL_AUDIT_RULES } from '@shared/sqlAudit'
import { NOTIFICATION_KEYS } from '@shared/notifications'
import { ALL_SHORTCUT_KEYS } from '@shared/shortcutActions'
import { DATABASE_EDITOR_BOOLEAN_KEYS } from '@shared/databaseEditor'
import { getConfigArrayMergeRule } from '@shared/configArrayMerge'
import type { AutoSaveMergeEntry } from './autoSaveExternalMerge'

export type AutoSaveKind = 'general' | 'model' | 'assistant' | 'database' | 'sql' | 'network' | 'shortcuts'

function trimmedString(value: any): string {
  return typeof value === 'string' ? value.trim() : ''
}

function createGeneralEntries(deps: any): AutoSaveMergeEntry[] {
  const {
    autoStart,
    closeAction,
    recentToolsLimit,
    logLevel,
    autoUpdate,
    updateCheckInterval,
    theme,
    themeStyle,
    fontSize,
    fontFamily,
    contentWidth,
    backgroundImage,
    backgroundSize,
    backgroundOpacity,
    backgroundBlur,
    language,
    notifications,
    clipboardPersist,
    clipboardMaxEntries
  } = deps

  return [
    {
      path: ['app', 'auto_start'],
      external: (config) => config.app.auto_start === true,
      apply: (value) => {
        autoStart.value = value === true
      }
    },
    {
      path: ['app', 'close_action'],
      external: (config) => config.app.close_action || 'ask',
      apply: (value) => {
        closeAction.value = value || 'ask'
      }
    },
    {
      path: ['app', 'recent_tools_limit'],
      external: (config) => config.app.recent_tools_limit,
      apply: (value) => {
        recentToolsLimit.value = String(value)
      }
    },
    {
      path: ['app', 'log_level'],
      external: (config) => config.app.log_level,
      apply: (value) => {
        logLevel.value = value
      }
    },
    {
      path: ['update', 'auto_update'],
      external: (config) => config.update.auto_update !== false,
      apply: (value) => {
        autoUpdate.value = value !== false
      }
    },
    {
      path: ['update', 'check_interval'],
      external: (config) => config.update.check_interval,
      apply: (value) => {
        updateCheckInterval.value = String(value)
      }
    },
    {
      path: ['appearance', 'theme'],
      external: (config) => config.appearance.theme,
      apply: (value) => {
        theme.value = value
      }
    },
    {
      path: ['appearance', 'theme_style'],
      external: (config) => config.appearance.theme_style,
      apply: (value) => {
        themeStyle.value = value
      }
    },
    {
      path: ['appearance', 'font_size'],
      external: (config) => config.appearance.font_size,
      apply: (value) => {
        fontSize.value = value
      }
    },
    {
      path: ['appearance', 'font_family'],
      external: (config) => config.appearance.font_family,
      apply: (value) => {
        fontFamily.value = value
      }
    },
    {
      path: ['appearance', 'content_width'],
      external: (config) => config.appearance.content_width,
      apply: (value) => {
        contentWidth.value = value
      }
    },
    {
      path: ['appearance', 'background_image'],
      external: (config) => config.appearance.background_image || '',
      apply: (value) => {
        backgroundImage.value = value || ''
      }
    },
    {
      path: ['appearance', 'background_size'],
      external: (config) => config.appearance.background_size,
      apply: (value) => {
        backgroundSize.value = value
      }
    },
    {
      path: ['appearance', 'background_opacity'],
      external: (config) => config.appearance.background_opacity,
      apply: (value) => {
        backgroundOpacity.value = value
      }
    },
    {
      path: ['appearance', 'background_blur'],
      external: (config) => config.appearance.background_blur,
      apply: (value) => {
        backgroundBlur.value = value
      }
    },
    {
      path: ['appearance', 'language'],
      external: (config) => config.appearance.language,
      apply: (value) => {
        language.value = value
      }
    },
    ...NOTIFICATION_KEYS.map((key) => ({
      path: ['notifications', key],
      external: (config: any) => config.notifications?.[key] ?? 'system',
      apply: (value: any) => {
        notifications.value = { ...notifications.value, [key]: value }
      }
    })),
    {
      path: ['clipboard_history', 'persist'],
      external: (config) => config.clipboard_history.persist === true,
      apply: (value) => {
        clipboardPersist.value = value === true
      }
    },
    {
      path: ['clipboard_history', 'max_entries'],
      external: (config) => config.clipboard_history.max_entries,
      apply: (value) => {
        clipboardMaxEntries.value = value
      }
    }
  ]
}

function createModelEntries(deps: any): AutoSaveMergeEntry[] {
  const { aiProvider, aiTimeout, retryAttempts, retryBaseDelay, aiMonthlyBudget, fallbackEnabled, fallbackModels } =
    deps

  return [
    {
      path: ['ai', 'provider'],
      external: (config) => config.ai.provider || 'bailian',
      apply: (value) => {
        aiProvider.value = value
      }
    },
    {
      path: ['ai', 'timeout'],
      external: (config) => config.ai.timeout,
      apply: (value) => {
        aiTimeout.value = String(value)
      }
    },
    {
      path: ['ai', 'retry', 'attempts'],
      external: (config) => config.ai.retry.attempts,
      apply: (value) => {
        retryAttempts.value = String(value)
      }
    },
    {
      path: ['ai', 'retry', 'base_delay_ms'],
      external: (config) => config.ai.retry.baseDelayMs ?? config.ai.retry.base_delay_ms,
      apply: (value) => {
        retryBaseDelay.value = String(value)
      }
    },
    {
      path: ['ai', 'monthly_budget'],
      external: (config) => config.ai.monthly_budget,
      apply: (value) => {
        aiMonthlyBudget.value = Number(value) > 0 ? String(value) : ''
      }
    },
    {
      path: ['ai', 'fallback', 'enabled'],
      external: (config) => config.ai.fallback.enabled !== false,
      apply: (value) => {
        fallbackEnabled.value = value !== false
      }
    },
    {
      path: ['ai', 'fallback', 'models'],
      external: (config) =>
        (Array.isArray(config.ai.fallback.models) ? config.ai.fallback.models : [])
          .map((entry) => String(entry).trim())
          .filter(Boolean),
      apply: (value) => {
        fallbackModels.value = Array.isArray(value) ? [...value] : []
      }
    }
  ]
}

function createAssistantEntries(deps: any): AutoSaveMergeEntry[] {
  const {
    aiPersona,
    aiTemperature,
    usageShow,
    aiCompressThreshold,
    aiCompressKeepRecent,
    aiMaxAttachments,
    aiMaxImageMb,
    aiMaxTextKb,
    agentMaxIterations,
    agentTimeoutMin,
    agentPlanSteps,
    agentParallelTools,
    scenarioPlanner,
    scenarioCompression,
    scenarioInline,
    toolPolicy,
    toolLoadingMode,
    aiToolAllowlist,
    aiMcpToolGrants,
    aiToolGrants,
    localPureMode,
    localCompression,
    localAllowTools,
    localBlockTools,
    toolResultMaxKb,
    toolResultRunKb,
    toolResultRetentionDays
  } = deps

  return [
    {
      path: ['ai', 'persona'],
      external: (config) => config.ai.persona || '',
      apply: (value) => {
        aiPersona.value = value || ''
      }
    },
    {
      path: ['ai', 'temperature'],
      external: (config) => config.ai.temperature ?? null,
      apply: (value) => {
        aiTemperature.value = value === null || value === undefined ? '' : String(value)
      }
    },
    {
      path: ['ai', 'usage', 'show'],
      external: (config) => config.ai.usage.show === true,
      apply: (value) => {
        usageShow.value = value === true
      }
    },
    {
      path: ['ai', 'context', 'compress_threshold'],
      external: (config) => config.ai.context.compress_threshold,
      apply: (value) => {
        aiCompressThreshold.value = String(value)
      }
    },
    {
      path: ['ai', 'context', 'keep_recent'],
      external: (config) => config.ai.context.keep_recent,
      apply: (value) => {
        aiCompressKeepRecent.value = String(value)
      }
    },
    {
      path: ['ai', 'attachments', 'max_count'],
      external: (config) => config.ai.attachments.max_count,
      apply: (value) => {
        aiMaxAttachments.value = String(value)
      }
    },
    {
      path: ['ai', 'attachments', 'max_image_mb'],
      external: (config) => config.ai.attachments.max_image_mb,
      apply: (value) => {
        aiMaxImageMb.value = String(value)
      }
    },
    {
      path: ['ai', 'attachments', 'max_text_kb'],
      external: (config) => config.ai.attachments.max_text_kb,
      apply: (value) => {
        aiMaxTextKb.value = String(value)
      }
    },
    {
      path: ['ai', 'agent', 'max_iterations'],
      external: (config) => config.ai.agent.max_iterations,
      apply: (value) => {
        agentMaxIterations.value = String(value)
      }
    },
    {
      path: ['ai', 'agent', 'timeout_min'],
      external: (config) => config.ai.agent.timeout_min,
      apply: (value) => {
        agentTimeoutMin.value = String(value)
      }
    },
    {
      path: ['ai', 'agent', 'max_plan_steps'],
      external: (config) => config.ai.agent.max_plan_steps,
      apply: (value) => {
        agentPlanSteps.value = String(value)
      }
    },
    {
      path: ['ai', 'agent', 'max_parallel_tools'],
      external: (config) => config.ai.agent.max_parallel_tools,
      apply: (value) => {
        agentParallelTools.value = String(value)
      }
    },
    {
      path: ['ai', 'agent', 'scenario_models', 'planner'],
      external: (config) => trimmedString(config.ai.agent.scenario_models?.planner),
      apply: (value) => {
        scenarioPlanner.value = value
      }
    },
    {
      path: ['ai', 'agent', 'scenario_models', 'compression'],
      external: (config) => trimmedString(config.ai.agent.scenario_models?.compression),
      apply: (value) => {
        scenarioCompression.value = value
      }
    },
    {
      path: ['ai', 'agent', 'scenario_models', 'inline'],
      external: (config) => trimmedString(config.ai.agent.scenario_models?.inline),
      apply: (value) => {
        scenarioInline.value = value
      }
    },
    {
      path: ['ai', 'agent', 'tool_policy'],
      external: (config) => config.ai.agent.tool_policy || 'all',
      apply: (value) => {
        toolPolicy.value = value || 'all'
      }
    },
    {
      path: ['ai', 'agent', 'tool_loading'],
      external: (config) => config.ai.agent.tool_loading,
      apply: (value) => {
        toolLoadingMode.value = value
      }
    },
    {
      path: ['ai', 'agent', 'tool_allowlist'],
      external: (config) => [...(config.ai.agent.tool_allowlist || [])],
      apply: (value) => {
        aiToolAllowlist.value = Array.isArray(value) ? [...value] : []
      }
    },
    {
      path: ['ai', 'agent', 'mcp_tool_grants'],
      external: (config) => [...(config.ai.agent.mcp_tool_grants || [])],
      apply: (value) => {
        aiMcpToolGrants.value = Array.isArray(value) ? [...value] : []
      }
    },
    {
      path: ['ai', 'agent', 'tool_grants'],
      external: (config) => [...(config.ai.agent.tool_grants || [])],
      apply: (value) => {
        aiToolGrants.value = Array.isArray(value) ? [...value] : []
      }
    },
    {
      path: ['ai', 'local', 'pure_mode'],
      external: (config) => config.ai.local?.pure_mode === true,
      apply: (value) => {
        localPureMode.value = value === true
      }
    },
    {
      path: ['ai', 'local', 'compression'],
      external: (config) => config.ai.local?.compression,
      apply: (value) => {
        localCompression.value = value
      }
    },
    {
      path: ['ai', 'local', 'allow_tools'],
      external: (config) => [...(config.ai.local?.allow_tools || [])],
      apply: (value) => {
        localAllowTools.value = Array.isArray(value) ? [...value] : []
      }
    },
    {
      path: ['ai', 'local', 'block_tools'],
      external: (config) => [...(config.ai.local?.block_tools || [])],
      apply: (value) => {
        localBlockTools.value = Array.isArray(value) ? [...value] : []
      }
    },
    {
      path: ['ai', 'tool_result', 'max_kb'],
      external: (config) => config.ai.tool_result.max_kb,
      apply: (value) => {
        toolResultMaxKb.value = String(value)
      }
    },
    {
      path: ['ai', 'tool_result', 'run_kb'],
      external: (config) => config.ai.tool_result.run_kb,
      apply: (value) => {
        toolResultRunKb.value = String(value)
      }
    },
    {
      path: ['ai', 'tool_result', 'retention_days'],
      external: (config) => config.ai.tool_result.retention_days,
      apply: (value) => {
        toolResultRetentionDays.value = String(value)
      }
    }
  ]
}

function createDatabaseEntries(deps: any): AutoSaveMergeEntry[] {
  const {
    databaseSafeMode,
    databaseAuditEnabled,
    databaseAuditStrict,
    databaseAuditRules,
    databaseOperationLogEnabled,
    databasePageSize,
    databaseRefreshInterval,
    databaseTransferBatchSize,
    databaseHistoryLimit,
    databaseQueryTimeout,
    databaseQueryAutoLimit,
    databaseQueryLimitRows,
    databaseExportRows,
    databaseExportDelimiter,
    databaseExportEncoding,
    databaseExportHeader,
    databaseImportEncoding,
    databaseImportTransaction,
    databaseNullText,
    databaseDateFormat,
    databaseRowDensity,
    databaseStopOnError,
    databaseExactCount,
    databaseAuditMaxMb,
    databaseDefaultReadonly,
    databaseAutoReconnect,
    databasePausePollingHidden,
    databaseEditor,
    databaseEditorFontSize,
    databaseEditorTabSize
  } = deps

  return [
    {
      path: ['database', 'safe_mode'],
      external: (config) => config.database.safe_mode !== false,
      apply: (value) => {
        databaseSafeMode.value = value !== false
      }
    },
    {
      path: ['database', 'audit', 'enabled'],
      external: (config) => config.database.audit.enabled === true,
      apply: (value) => {
        databaseAuditEnabled.value = value === true
      }
    },
    {
      path: ['database', 'audit', 'strict'],
      external: (config) => config.database.audit.strict === true,
      apply: (value) => {
        databaseAuditStrict.value = value === true
      }
    },
    ...SQL_AUDIT_RULES.map((rule) => ({
      path: ['database', 'audit', 'rules', rule.id],
      external: (config: any) => config.database.audit.rules?.[rule.id] ?? (DEFAULT_SQL_AUDIT_RULES as any)[rule.id],
      apply: (value: any) => {
        databaseAuditRules.value = { ...databaseAuditRules.value, [rule.id]: value === true }
      }
    })),
    {
      path: ['database', 'operation_log_enabled'],
      external: (config) => config.database.operation_log_enabled !== false,
      apply: (value) => {
        databaseOperationLogEnabled.value = value !== false
      }
    },
    {
      path: ['database', 'page_size'],
      external: (config) => config.database.page_size,
      apply: (value) => {
        databasePageSize.value = String(value)
      }
    },
    {
      path: ['database', 'refresh_interval'],
      external: (config) => config.database.refresh_interval,
      apply: (value) => {
        databaseRefreshInterval.value = String(value)
      }
    },
    {
      path: ['database', 'transfer_batch_size'],
      external: (config) => config.database.transfer_batch_size,
      apply: (value) => {
        databaseTransferBatchSize.value = String(value)
      }
    },
    {
      path: ['database', 'history_limit'],
      external: (config) => config.database.history_limit,
      apply: (value) => {
        databaseHistoryLimit.value = String(value)
      }
    },
    {
      path: ['database', 'query_timeout'],
      external: (config) => config.database.query_timeout,
      apply: (value) => {
        databaseQueryTimeout.value = String(value)
      }
    },
    {
      path: ['database', 'query_auto_limit'],
      external: (config) => config.database.query_auto_limit !== false,
      apply: (value) => {
        databaseQueryAutoLimit.value = value !== false
      }
    },
    {
      path: ['database', 'query_limit_rows'],
      external: (config) => config.database.query_limit_rows,
      apply: (value) => {
        databaseQueryLimitRows.value = String(value)
      }
    },
    {
      path: ['database', 'export_default_rows'],
      external: (config) => config.database.export_default_rows,
      apply: (value) => {
        databaseExportRows.value = String(value)
      }
    },
    {
      path: ['database', 'export_delimiter'],
      external: (config) => config.database.export_delimiter,
      apply: (value) => {
        databaseExportDelimiter.value = value
      }
    },
    {
      path: ['database', 'export_encoding'],
      external: (config) => config.database.export_encoding,
      apply: (value) => {
        databaseExportEncoding.value = value
      }
    },
    {
      path: ['database', 'export_header'],
      external: (config) => config.database.export_header !== false,
      apply: (value) => {
        databaseExportHeader.value = value !== false
      }
    },
    {
      path: ['database', 'import_encoding'],
      external: (config) => config.database.import_encoding,
      apply: (value) => {
        databaseImportEncoding.value = value
      }
    },
    {
      path: ['database', 'import_transaction'],
      external: (config) => config.database.import_transaction !== false,
      apply: (value) => {
        databaseImportTransaction.value = value !== false
      }
    },
    {
      path: ['database', 'null_text'],
      external: (config) => config.database.null_text,
      apply: (value) => {
        databaseNullText.value = value
      }
    },
    {
      path: ['database', 'date_format'],
      external: (config) => config.database.date_format,
      apply: (value) => {
        databaseDateFormat.value = value
      }
    },
    {
      path: ['database', 'row_density'],
      external: (config) => config.database.row_density,
      apply: (value) => {
        databaseRowDensity.value = value
      }
    },
    {
      path: ['database', 'stop_on_error'],
      external: (config) => config.database.stop_on_error === true,
      apply: (value) => {
        databaseStopOnError.value = value === true
      }
    },
    {
      path: ['database', 'exact_count'],
      external: (config) => config.database.exact_count === true,
      apply: (value) => {
        databaseExactCount.value = value === true
      }
    },
    {
      path: ['database', 'audit_max_mb'],
      external: (config) => config.database.audit_max_mb,
      apply: (value) => {
        databaseAuditMaxMb.value = String(value)
      }
    },
    {
      path: ['database', 'default_readonly'],
      external: (config) => config.database.default_readonly === true,
      apply: (value) => {
        databaseDefaultReadonly.value = value === true
      }
    },
    {
      path: ['database', 'auto_reconnect'],
      external: (config) => config.database.auto_reconnect !== false,
      apply: (value) => {
        databaseAutoReconnect.value = value !== false
      }
    },
    {
      path: ['database', 'pause_polling_hidden'],
      external: (config) => config.database.pause_polling_hidden !== false,
      apply: (value) => {
        databasePausePollingHidden.value = value !== false
      }
    },
    {
      path: ['database', 'editor', 'theme'],
      external: (config) => config.database.editor.theme,
      apply: (value) => {
        databaseEditor.value = { ...databaseEditor.value, theme: value }
      }
    },
    {
      path: ['database', 'editor', 'font_size'],
      external: (config) => config.database.editor.font_size,
      apply: (value) => {
        databaseEditor.value = { ...databaseEditor.value, font_size: value }
        databaseEditorFontSize.value = String(value)
      }
    },
    {
      path: ['database', 'editor', 'tab_size'],
      external: (config) => config.database.editor.tab_size,
      apply: (value) => {
        databaseEditor.value = { ...databaseEditor.value, tab_size: value }
        databaseEditorTabSize.value = String(value)
      }
    },
    ...DATABASE_EDITOR_BOOLEAN_KEYS.map((key) => ({
      path: ['database', 'editor', key],
      external: (config: any) => config.database.editor?.[key] === true,
      apply: (value: any) => {
        databaseEditor.value = { ...databaseEditor.value, [key]: value === true }
      }
    }))
  ]
}

function createSqlEntries(deps: any): AutoSaveMergeEntry[] {
  const { basePath, developerChName, developerEnName, textEditApp, databases, scriptTypes } = deps

  return [
    {
      path: ['sql_generator', 'base_path'],
      external: (config) => config.sql_generator.base_path || '',
      apply: (value) => {
        basePath.value = value || ''
      }
    },
    {
      path: ['sql_generator', 'developer', 'ch_name'],
      external: (config) => config.sql_generator.developer.ch_name || '',
      apply: (value) => {
        developerChName.value = value || ''
      }
    },
    {
      path: ['sql_generator', 'developer', 'en_name'],
      external: (config) => config.sql_generator.developer.en_name || '',
      apply: (value) => {
        developerEnName.value = value || ''
      }
    },
    {
      path: ['sql_generator', 'text_edit_app'],
      external: (config) => config.sql_generator.text_edit_app || '',
      apply: (value) => {
        textEditApp.value = value || ''
      }
    },
    {
      path: ['sql_generator', 'databases'],
      external: (config) =>
        (Array.isArray(config.sql_generator.databases) ? config.sql_generator.databases : [])
          .map((name) => String(name).trim())
          .filter(Boolean),
      apply: (value) => {
        databases.value = (Array.isArray(value) ? value : []).map((name) => ({ name, error: false }))
      }
    },
    {
      path: ['sql_generator', 'script_types'],
      external: (config) =>
        (Array.isArray(config.sql_generator.script_types) ? config.sql_generator.script_types : [])
          .map((item) => ({
            name: trimmedString(item?.name),
            description: trimmedString(item?.description)
          }))
          .filter((item) => item.name),
      apply: (value) => {
        scriptTypes.value = (Array.isArray(value) ? value : []).map((item) => ({
          name: item.name,
          description: item.description || '',
          error: false
        }))
      }
    }
  ]
}

function createNetworkEntries(deps: any): AutoSaveMergeEntry[] {
  const { proxyMode, proxyUrl, proxyBypass, marketSources } = deps

  return [
    {
      path: ['network', 'proxy', 'mode'],
      external: (config) => config.network.proxy.mode || 'system',
      apply: (value) => {
        proxyMode.value = value || 'system'
      }
    },
    {
      path: ['network', 'proxy', 'url'],
      external: (config) => trimmedString(config.network.proxy.url),
      apply: (value) => {
        proxyUrl.value = value
      }
    },
    {
      path: ['network', 'proxy', 'bypass'],
      external: (config) => trimmedString(config.network.proxy.bypass) || DEFAULT_PROXY_BYPASS,
      apply: (value) => {
        proxyBypass.value = value || DEFAULT_PROXY_BYPASS
      }
    },
    ...(['clawhub', 'mcp_registry', 'update_feed'] as const).map((key) => ({
      path: ['network', 'market_sources', key],
      external: (config: any) =>
        trimmedString(config.network.market_sources?.[key] ?? DEFAULT_MARKET_SOURCES[key] ?? ''),
      apply: (value: any) => {
        marketSources.value = { ...marketSources.value, [key]: value }
      }
    }))
  ]
}

function createShortcutEntries(deps: any): AutoSaveMergeEntry[] {
  const { shortcuts } = deps

  return [
    ...ALL_SHORTCUT_KEYS.map((key) => ({
      path: ['app', 'shortcuts', key],
      external: (config: any) => config.app.shortcuts?.[key] ?? '',
      apply: (value: any) => {
        shortcuts.value = { ...shortcuts.value, [key]: value }
      }
    }))
  ]
}

export function hasAutoSaveConfigSection(kind: AutoSaveKind, config: any): boolean {
  if (!config || typeof config !== 'object') return false
  switch (kind) {
    case 'general':
      return Boolean(
        config.app && config.update && config.appearance && config.notifications && config.clipboard_history
      )
    case 'model':
      return Boolean(config.ai && config.ai.retry && config.ai.fallback)
    case 'assistant':
      return Boolean(
        config.ai &&
        config.ai.usage &&
        config.ai.context &&
        config.ai.attachments &&
        config.ai.agent &&
        config.ai.local &&
        config.ai.tool_result
      )
    case 'database':
      return Boolean(config.database && config.database.audit && config.database.editor)
    case 'sql':
      return Boolean(config.sql_generator && config.sql_generator.developer)
    case 'network':
      return Boolean(config.network && config.network.proxy && config.network.market_sources)
    case 'shortcuts':
      return Boolean(config.app && config.app.shortcuts)
    default:
      return false
  }
}

function applyArrayMergeRules(entries: AutoSaveMergeEntry[]): AutoSaveMergeEntry[] {
  return entries.map((entry) => {
    const rule = getConfigArrayMergeRule(entry.path)
    return rule ? { ...entry, ...rule } : entry
  })
}

export function createAutoSaveExternalEntries(deps: any): Record<AutoSaveKind, AutoSaveMergeEntry[]> {
  return {
    general: applyArrayMergeRules(createGeneralEntries(deps)),
    model: applyArrayMergeRules(createModelEntries(deps)),
    assistant: applyArrayMergeRules(createAssistantEntries(deps)),
    database: applyArrayMergeRules(createDatabaseEntries(deps)),
    sql: applyArrayMergeRules(createSqlEntries(deps)),
    network: applyArrayMergeRules(createNetworkEntries(deps)),
    shortcuts: applyArrayMergeRules(createShortcutEntries(deps))
  }
}
