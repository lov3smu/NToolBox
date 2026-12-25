import { getConfig, getAiProviders, getPackageInfo } from '@/ipc'
import { DEFAULT_LOCALE } from '@shared/i18n'
import { normalizeRecentToolsLimit } from '@shared/navTools'
import { normalizeMonthlyBudget } from '@shared/aiCost'
import { normalizeDatabaseEditorConfig } from '@shared/databaseEditor'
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
} from '@shared/databaseClient'
import { normalizeUpdateCheckInterval } from '@shared/updater'
import { DEFAULT_SQL_AUDIT_RULES } from '@shared/sqlAudit'
import { DEFAULT_PROXY_BYPASS, DEFAULT_MARKET_SOURCES } from '@shared/network'
import {
  normalizeToolPolicy,
  normalizeToolLoading,
  normalizeAiTimeout,
  normalizeAiRetryConfig,
  normalizeAiUsageConfig,
  normalizeAiCompressThreshold,
  normalizeAiCompressKeepRecent,
  normalizeAiMaxAttachments,
  normalizeAiMaxImageMb,
  normalizeAiMaxTextKb,
  normalizeAiAgentMaxIterations,
  normalizeAiAgentTimeoutMin,
  normalizeAiAgentPlanSteps,
  normalizeAiAgentParallelTools,
  normalizeAiToolResultMaxKb,
  normalizeAiToolResultRunKb,
  normalizeAiToolResultRetentionDays,
  normalizeToolAllowlist,
  normalizeMcpToolGrants,
  normalizeToolGrants
} from '@shared/aiBehavior'
import { normalizeAiLocalConfig } from '@shared/aiLocal'
import { normalizeNotificationConfig } from '@shared/notifications'
import { normalizeClipboardHistoryConfig } from '@shared/clipboardSettings'
import { normalizeLogLevel } from '@shared/logLevels'
import {
  applyBackgroundSettings,
  applyContentWidth,
  applyFontFamily,
  applyFontSize,
  applyTheme,
  applyThemeStyle,
  getBackgroundBlurPreference,
  getBackgroundOpacityPreference,
  getBackgroundSizePreference,
  getContentWidthPreference,
  getFontFamilyPreference,
  getFontSizePreference,
  getThemePreference,
  getThemeStylePreference,
  normalizeBackgroundBlurPreference,
  normalizeBackgroundOpacityPreference,
  normalizeBackgroundSizePreference,
  normalizeContentWidthPreference,
  normalizeFontFamilyPreference,
  normalizeFontSizePreference,
  normalizeThemeStyle
} from '@/utils/theme'
import { t, setLocale } from '@/i18n'

export async function loadSettingsConfig(deps) {
  const {
    AUTO_SAVE_KINDS,
    agentMaxIterations,
    agentParallelTools,
    agentPlanSteps,
    agentTimeoutMin,
    aiApiKeys,
    aiBaseUrls,
    aiCompressKeepRecent,
    aiCompressThreshold,
    aiMaxAttachments,
    aiMaxImageMb,
    aiMaxTextKb,
    aiMcpToolGrants,
    aiModels,
    aiMonthlyBudget,
    aiPersona,
    aiProvider,
    aiProviders,
    aiTemperature,
    aiTimeout,
    aiToolAllowlist,
    aiToolGrants,
    localAllowTools,
    localBlockTools,
    localCompression,
    localPureMode,
    author,
    autoSaveIo,
    autoStart,
    autoUpdate,
    backgroundBlur,
    backgroundImage,
    backgroundOpacity,
    backgroundPreview,
    backgroundSize,
    basePath,
    clipboardMaxEntries,
    clipboardPersist,
    closeAction,
    contentWidth,
    databaseAuditEnabled,
    databaseAuditMaxMb,
    databaseAuditRules,
    databaseAuditStrict,
    databaseAutoReconnect,
    databaseDateFormat,
    databaseDefaultReadonly,
    databaseEditor,
    databaseEditorFontSize,
    databaseEditorTabSize,
    databaseExactCount,
    databaseExportDelimiter,
    databaseExportEncoding,
    databaseExportHeader,
    databaseExportRows,
    databaseHistoryLimit,
    databaseImportEncoding,
    databaseImportTransaction,
    databaseNullText,
    databaseOperationLogEnabled,
    databasePageSize,
    databasePausePollingHidden,
    databaseQueryAutoLimit,
    databaseQueryLimitRows,
    databaseQueryTimeout,
    databaseRefreshInterval,
    databaseRowDensity,
    databaseSafeMode,
    databaseStopOnError,
    databaseTransferBatchSize,
    databases,
    developerChName,
    developerEnName,
    editorPresets,
    expandedProviders,
    fallbackEnabled,
    fallbackModels,
    fontFamily,
    fontSize,
    initModelConfigs,
    initTabFromQuery,
    language,
    loadManagedProfileInfo,
    loadSyncInfo,
    logLevel,
    markAutoSaveReady,
    marketSources,
    notifications,
    openCustomSettings,
    platform,
    proxyBypass,
    proxyMode,
    proxyUrl,
    recentToolsLimit,
    refreshAiBudgetStatus,
    retryAttempts,
    retryBaseDelay,
    savedApiKeys,
    savedBaseUrls,
    savedCustomProviders,
    scenarioCompression,
    scenarioInline,
    scenarioPlanner,
    scriptTypes,
    seedAutoSaveStates,
    shortcuts,
    showError,
    syncBackgroundImage,
    textEditApp,
    theme,
    themeStyle,
    toolLoadingMode,
    toolPolicy,
    toolResultMaxKb,
    toolResultRetentionDays,
    toolResultRunKb,
    updateCheckInterval,
    usageShow,
    version,
    visibleProviders
  } = deps

  if (platform.value.includes('win')) {
    editorPresets.value = [
      { name: 'VS Code', path: 'C:\\Program Files\\Microsoft VS Code\\Code.exe' },
      { name: 'Notepad++', path: 'C:\\Program Files\\Notepad++\\notepad++.exe' },
      { name: 'Sublime Text', path: 'C:\\Program Files\\Sublime Text\\sublime_text.exe' },
      {
        get name() {
          return t('记事本')
        },
        path: 'C:\\Windows\\System32\\notepad.exe'
      }
    ]
  } else if (platform.value.includes('mac')) {
    editorPresets.value = [
      { name: 'VS Code', path: '/Applications/Visual Studio Code.app' },
      { name: 'Sublime Text', path: '/Applications/Sublime Text.app' },
      { name: 'TextEdit', path: '/Applications/TextEdit.app' },
      { name: 'Vim', path: '/usr/bin/vim' }
    ]
  } else {
    editorPresets.value = [
      { name: 'VS Code', path: '/usr/bin/code' },
      { name: 'Sublime Text', path: '/usr/bin/subl' },
      { name: 'Vim', path: '/usr/bin/vim' },
      { name: 'Nano', path: '/usr/bin/nano' },
      { name: 'Gedit', path: '/usr/bin/gedit' }
    ]
  }

  initTabFromQuery()

  const config = await getConfig()
  // getConfig 的兜底可能是空对象：显式提示而不是让后续读取抛错导致页面空白
  if (!config?.sql_generator || !config?.app || !config?.appearance || !config?.database || !config?.update) {
    showError(t('读取配置失败，请重启应用'))
    return
  }
  basePath.value = config.sql_generator.base_path || ''
  developerChName.value = config.sql_generator.developer.ch_name || ''
  developerEnName.value = config.sql_generator.developer.en_name || ''
  textEditApp.value = config.sql_generator.text_edit_app || ''
  void loadManagedProfileInfo()
  void loadSyncInfo()
  autoUpdate.value = config.update.auto_update !== false
  autoStart.value = config.app.auto_start === true
  databaseSafeMode.value = config.database.safe_mode !== false
  databaseAuditEnabled.value = config.database.audit.enabled === true
  databaseAuditStrict.value = config.database.audit.strict === true
  databaseOperationLogEnabled.value = config.database.operation_log_enabled !== false
  databaseAuditRules.value = { ...DEFAULT_SQL_AUDIT_RULES, ...(config.database.audit.rules || {}) }
  closeAction.value = config.app.close_action || 'ask'
  updateCheckInterval.value = String(normalizeUpdateCheckInterval(config.update.check_interval))
  recentToolsLimit.value = String(normalizeRecentToolsLimit(config.app.recent_tools_limit))
  notifications.value = normalizeNotificationConfig(config.notifications)
  const clipboardConfig = normalizeClipboardHistoryConfig(config.clipboard_history)
  clipboardPersist.value = clipboardConfig.persist
  clipboardMaxEntries.value = clipboardConfig.max_entries
  theme.value = config.appearance.theme || getThemePreference()
  applyTheme(theme.value)
  themeStyle.value = normalizeThemeStyle(config.appearance.theme_style || getThemeStylePreference())
  applyThemeStyle(themeStyle.value)
  fontSize.value = normalizeFontSizePreference(config.appearance.font_size || getFontSizePreference())
  applyFontSize(fontSize.value)
  fontFamily.value = normalizeFontFamilyPreference(config.appearance.font_family || getFontFamilyPreference())
  applyFontFamily(fontFamily.value)
  contentWidth.value = normalizeContentWidthPreference(config.appearance.content_width || getContentWidthPreference())
  applyContentWidth(contentWidth.value)
  backgroundSize.value = normalizeBackgroundSizePreference(
    config.appearance.background_size || getBackgroundSizePreference()
  )
  backgroundOpacity.value = normalizeBackgroundOpacityPreference(
    config.appearance.background_opacity ?? getBackgroundOpacityPreference()
  )
  backgroundBlur.value = normalizeBackgroundBlurPreference(
    config.appearance.background_blur ?? getBackgroundBlurPreference()
  )
  applyBackgroundSettings({
    size: backgroundSize.value,
    opacity: backgroundOpacity.value,
    blur: backgroundBlur.value
  })
  backgroundImage.value = config.appearance.background_image || ''
  void syncBackgroundImage(backgroundImage.value).then((url) => {
    backgroundPreview.value = url
  })
  language.value = config.appearance.language || DEFAULT_LOCALE
  setLocale(language.value)
  aiProvider.value = config.ai.provider || 'bailian'
  aiApiKeys.value = { ...aiApiKeys.value, ...(config.ai.keys || {}) }
  aiBaseUrls.value = { ...(config.ai.base_urls || {}) }
  savedApiKeys.value = { ...aiApiKeys.value }
  savedBaseUrls.value = { ...aiBaseUrls.value }
  aiModels.value = config.ai.models && typeof config.ai.models === 'object' ? config.ai.models : {}
  fallbackEnabled.value = config.ai.fallback.enabled !== false
  fallbackModels.value = Array.isArray(config.ai.fallback.models) ? [...config.ai.fallback.models] : []
  databases.value = (config.sql_generator.databases || []).map((name) => ({ name, error: false }))
  databaseEditor.value = normalizeDatabaseEditorConfig(config.database.editor)
  scriptTypes.value = (config.sql_generator.script_types || []).map((st) => ({
    name: st.name,
    description: st.description || '',
    error: false
  }))

  if (config.app.shortcuts) {
    shortcuts.value = { ...shortcuts.value, ...config.app.shortcuts }
  }

  const proxy = config.network?.proxy || {}
  proxyMode.value = proxy.mode || 'system'
  proxyUrl.value = proxy.url || ''
  proxyBypass.value = proxy.bypass || DEFAULT_PROXY_BYPASS
  marketSources.value = { ...DEFAULT_MARKET_SOURCES, ...(config.network.market_sources || {}) }
  aiPersona.value = typeof config.ai.persona === 'string' ? config.ai.persona : ''
  aiTemperature.value =
    config.ai.temperature === null || config.ai.temperature === undefined ? '' : String(config.ai.temperature)
  const scenarioModels = config.ai.agent.scenario_models || {}
  scenarioPlanner.value = typeof scenarioModels.planner === 'string' ? scenarioModels.planner : ''
  scenarioCompression.value = typeof scenarioModels.compression === 'string' ? scenarioModels.compression : ''
  scenarioInline.value = typeof scenarioModels.inline === 'string' ? scenarioModels.inline : ''
  toolPolicy.value = normalizeToolPolicy(config.ai.agent.tool_policy)
  toolLoadingMode.value = normalizeToolLoading(config.ai.agent.tool_loading)
  aiToolAllowlist.value = normalizeToolAllowlist(config.ai.agent.tool_allowlist || [])
  aiMcpToolGrants.value = normalizeMcpToolGrants(config.ai.agent.mcp_tool_grants || [])
  aiToolGrants.value = normalizeToolGrants(config.ai.agent.tool_grants || [])
  const localConfig = normalizeAiLocalConfig(config.ai.local)
  localPureMode.value = localConfig.pure_mode
  localCompression.value = localConfig.compression
  localAllowTools.value = localConfig.allow_tools
  localBlockTools.value = localConfig.block_tools
  aiTimeout.value = String(normalizeAiTimeout(config.ai.timeout))
  const retryConfig = normalizeAiRetryConfig(config.ai.retry)
  retryAttempts.value = String(retryConfig.attempts)
  retryBaseDelay.value = String(retryConfig.baseDelayMs)
  usageShow.value = normalizeAiUsageConfig(config.ai.usage).show
  logLevel.value = normalizeLogLevel(config.app?.log_level)
  const monthlyBudget = normalizeMonthlyBudget(config.ai.monthly_budget)
  aiMonthlyBudget.value = monthlyBudget > 0 ? String(monthlyBudget) : ''
  void refreshAiBudgetStatus()
  aiCompressThreshold.value = String(normalizeAiCompressThreshold(config.ai.context.compress_threshold))
  aiCompressKeepRecent.value = String(normalizeAiCompressKeepRecent(config.ai.context.keep_recent))
  aiMaxAttachments.value = String(normalizeAiMaxAttachments(config.ai.attachments.max_count))
  aiMaxImageMb.value = String(normalizeAiMaxImageMb(config.ai.attachments.max_image_mb))
  aiMaxTextKb.value = String(normalizeAiMaxTextKb(config.ai.attachments.max_text_kb))
  agentMaxIterations.value = String(normalizeAiAgentMaxIterations(config.ai.agent.max_iterations))
  agentTimeoutMin.value = String(normalizeAiAgentTimeoutMin(config.ai.agent.timeout_min))
  agentPlanSteps.value = String(normalizeAiAgentPlanSteps(config.ai.agent.max_plan_steps))
  agentParallelTools.value = String(normalizeAiAgentParallelTools(config.ai.agent.max_parallel_tools))
  toolResultMaxKb.value = String(normalizeAiToolResultMaxKb(config.ai.tool_result.max_kb))
  toolResultRunKb.value = String(normalizeAiToolResultRunKb(config.ai.tool_result.run_kb))
  toolResultRetentionDays.value = String(normalizeAiToolResultRetentionDays(config.ai.tool_result.retention_days))
  databasePageSize.value = String(normalizeDatabasePageSize(config.database.page_size))
  databaseRefreshInterval.value = String(normalizeDatabaseRefreshInterval(config.database.refresh_interval))
  databaseTransferBatchSize.value = String(normalizeDatabaseTransferBatchSize(config.database.transfer_batch_size))
  databaseHistoryLimit.value = String(normalizeDatabaseHistoryLimit(config.database.history_limit))
  databaseQueryTimeout.value = String(normalizeDatabaseQueryTimeout(config.database.query_timeout))
  databaseQueryAutoLimit.value = config.database.query_auto_limit !== false
  databaseQueryLimitRows.value = String(normalizeDatabaseQueryLimit(config.database.query_limit_rows))
  databaseExportRows.value = String(normalizeDatabaseExportRows(config.database.export_default_rows))
  databaseAuditMaxMb.value = String(normalizeDatabaseAuditMaxMb(config.database.audit_max_mb))
  databaseDefaultReadonly.value = config.database.default_readonly === true
  databaseAutoReconnect.value = config.database.auto_reconnect !== false
  databasePausePollingHidden.value = config.database.pause_polling_hidden !== false
  databaseEditorFontSize.value = String(normalizeDatabaseEditorConfig(config.database.editor).font_size)
  databaseEditorTabSize.value = String(normalizeDatabaseEditorConfig(config.database.editor).tab_size)
  databaseNullText.value = normalizeDatabaseNullText(config.database.null_text)
  databaseDateFormat.value = normalizeDatabaseDateFormat(config.database.date_format)
  databaseRowDensity.value = normalizeDatabaseRowDensity(config.database.row_density)
  databaseStopOnError.value = config.database.stop_on_error === true
  databaseExactCount.value = config.database.exact_count === true
  databaseExportDelimiter.value = normalizeDatabaseExportDelimiter(config.database.export_delimiter)
  databaseExportEncoding.value = normalizeDatabaseExportEncoding(config.database.export_encoding)
  databaseExportHeader.value = config.database.export_header !== false
  databaseImportEncoding.value = normalizeDatabaseImportEncoding(config.database.import_encoding)
  databaseImportTransaction.value = config.database.import_transaction !== false

  const providers = await getAiProviders()
  aiProviders.value = providers || []
  savedCustomProviders.value = aiProviders.value
    .filter((provider) => provider.custom)
    .map((provider) => ({ id: provider.type, name: String(provider.name || '') }))
  initModelConfigs(aiProviders.value)
  if (!visibleProviders.value.some((provider) => provider.type === aiProvider.value)) {
    aiProvider.value = visibleProviders.value[0]?.type || ''
  }
  expandedProviders.value = {}
  openCustomSettings.value = Object.fromEntries(
    aiProviders.value.map((provider) => [provider.type, Boolean((aiBaseUrls.value[provider.type] || '').trim())])
  )

  const packageJson = await getPackageInfo()
  if (packageJson.version) version.value = packageJson.version
  if (packageJson.author) {
    let a = packageJson.author
    a = a.replace(/<[^>]*>/g, '').trim()
    author.value = a
  }

  autoSaveIo.lastAutoStart = autoStart.value
  seedAutoSaveStates(AUTO_SAVE_KINDS)
  markAutoSaveReady()
}
