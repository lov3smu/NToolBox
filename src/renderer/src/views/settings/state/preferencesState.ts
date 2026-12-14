import { ref, computed } from 'vue'
import { t } from '@/i18n'
import { LOG_LEVEL_OPTIONS } from '@shared/logLevels'
import { formatAccelerator } from '@/utils/shortcut'
import { DEFAULT_LOCALE, LOCALE_OPTIONS } from '@shared/i18n'
import { getDefaultShortcuts } from '@shared/shortcutActions'
import { UPDATE_CHECK_INTERVAL_OPTIONS } from '@shared/updater'
import { RECENT_TOOLS_LIMIT_OPTIONS } from '@shared/navTools'
import { NOTIFICATION_CHANNEL_OPTIONS, NOTIFICATION_ITEMS, normalizeNotificationConfig } from '@shared/notifications'
import {
  CLIPBOARD_HISTORY_PRESET_LIMITS,
  normalizeClipboardHistoryConfig,
  normalizeClipboardHistoryLimit,
  parseClipboardHistoryLimit
} from '@shared/clipboardSettings'
import {
  PROXY_MODE_OPTIONS,
  DEFAULT_PROXY_BYPASS,
  DEFAULT_MARKET_SOURCES,
  UPDATE_FEED_DEFAULT_URL
} from '@shared/network'
import { SQL_AUDIT_RULES, DEFAULT_SQL_AUDIT_RULES } from '@shared/sqlAudit'
import {
  DATABASE_EDITOR_FONT_SIZE_OPTIONS,
  DATABASE_EDITOR_TAB_SIZE_OPTIONS,
  normalizeDatabaseEditorConfig
} from '@shared/databaseEditor'
import {
  DATABASE_AUDIT_MAX_MB_OPTIONS,
  DATABASE_DATE_FORMAT_OPTIONS,
  DATABASE_EXPORT_DELIMITER_OPTIONS,
  DATABASE_EXPORT_ENCODING_OPTIONS,
  DATABASE_EXPORT_ROWS_OPTIONS,
  DATABASE_HISTORY_LIMIT_OPTIONS,
  DATABASE_IMPORT_ENCODING_OPTIONS,
  DATABASE_NULL_TEXT_OPTIONS,
  DATABASE_PAGE_SIZE_OPTIONS,
  DATABASE_QUERY_LIMIT_OPTIONS,
  DATABASE_QUERY_TIMEOUT_OPTIONS,
  DATABASE_REFRESH_INTERVAL_OPTIONS,
  DATABASE_ROW_DENSITY_OPTIONS,
  DATABASE_TRANSFER_BATCH_SIZE_OPTIONS
} from '@shared/databaseClient'
import {
  AI_PRESETS,
  TOOL_POLICY_OPTIONS,
  TOOL_LOADING_MODE_OPTIONS,
  AI_TIMEOUT_OPTIONS,
  AI_COMPRESS_THRESHOLD_OPTIONS,
  AI_COMPRESS_KEEP_RECENT_OPTIONS,
  AI_MAX_ATTACHMENT_OPTIONS,
  AI_MAX_IMAGE_MB_OPTIONS,
  AI_MAX_TEXT_KB_OPTIONS,
  AI_AGENT_MAX_ITERATIONS_OPTIONS,
  AI_AGENT_TIMEOUT_MIN_OPTIONS,
  AI_AGENT_PLAN_STEPS_OPTIONS,
  AI_AGENT_PARALLEL_TOOLS_OPTIONS,
  AI_TOOL_RESULT_MAX_KB_OPTIONS,
  AI_TOOL_RESULT_RUN_KB_OPTIONS,
  AI_TOOL_RESULT_RETENTION_OPTIONS,
  AI_RETRY_ATTEMPTS_OPTIONS,
  AI_RETRY_BASE_DELAY_OPTIONS
} from '@shared/aiBehavior'
import { toSelectOptions } from '../settingsOptions'
import { AI_LOCAL_COMPRESSION_OPTIONS, AI_LOCAL_COMPRESSION_DEFAULT } from '@shared/aiLocal'

export function createPreferencesState({ isMac }) {
  const language = ref(DEFAULT_LOCALE)
  const languageOptions = LOCALE_OPTIONS
  const basePath = ref('')
  const developerChName = ref('')
  const developerEnName = ref('')
  const textEditApp = ref('')
  const autoUpdate = ref(true)
  const autoStart = ref(false)
  const logLevel = ref('info')
  const logLevelOptions = LOG_LEVEL_OPTIONS
  const closeAction = ref('ask')
  const closeActionOptions = [
    {
      value: 'ask',
      icon: 'info',
      get label() {
        return t('每次询问')
      },
      get hint() {
        return t('关闭时弹窗选择隐藏到托盘或退出')
      }
    },
    {
      value: 'hide',
      icon: 'eye-off',
      get label() {
        return t('隐藏到托盘')
      },
      get hint() {
        return t('关闭后窗口隐藏，应用在托盘继续运行')
      }
    },
    {
      value: 'quit',
      icon: 'power',
      get label() {
        return t('直接退出')
      },
      get hint() {
        return t('关闭窗口即完全退出应用')
      }
    }
  ]
  const updateCheckInterval = ref('1')
  const updateCheckIntervalOptions = toSelectOptions(UPDATE_CHECK_INTERVAL_OPTIONS)
  const recentToolsLimit = ref('4')
  const recentToolsLimitOptions = toSelectOptions(RECENT_TOOLS_LIMIT_OPTIONS)
  const notificationItems = NOTIFICATION_ITEMS
  const notificationChannelOptions = NOTIFICATION_CHANNEL_OPTIONS.map((option) => ({
    ...option,
    label: t(option.label),
    hint: t(option.hint)
  }))
  const notifications = ref(normalizeNotificationConfig())
  const clipboardLimitOptions = CLIPBOARD_HISTORY_PRESET_LIMITS.map((limit) => ({
    value: String(limit),
    label: t('{p0} 条', { p0: limit })
  }))
  const clipboardSettings = normalizeClipboardHistoryConfig()
  const clipboardPersist = ref(clipboardSettings.persist)
  const clipboardMaxEntriesSaved = ref(clipboardSettings.max_entries)
  const clipboardMaxEntriesDraft = ref(String(clipboardMaxEntriesSaved.value))
  const clipboardMaxEntries = computed({
    get: () => clipboardMaxEntriesSaved.value,
    set: (value) => {
      const next = normalizeClipboardHistoryLimit(value)
      clipboardMaxEntriesSaved.value = next
      clipboardMaxEntriesDraft.value = String(next)
    }
  })
  const clipboardMaxEntriesModel = computed<string, string | null>({
    get: () => clipboardMaxEntriesDraft.value,
    set: (value) => {
      if (value === null) {
        clipboardMaxEntriesDraft.value = String(clipboardMaxEntriesSaved.value)
        return
      }
      const next = String(value)
      clipboardMaxEntriesDraft.value = next
      const parsed = parseClipboardHistoryLimit(next)
      if (parsed !== null) clipboardMaxEntriesSaved.value = parsed
    }
  })

  const platform = ref('')
  const editorPresets = ref<any[]>([])
  const textEditorOptions = computed(() => [
    {
      value: '',
      icon: 'folder-open',
      get label() {
        return t('自定义路径')
      }
    },
    ...editorPresets.value.map((editor) => ({ value: editor.path, label: editor.name, icon: 'file-code' }))
  ])
  const databases = ref<any[]>([])
  const databaseEditor = ref(normalizeDatabaseEditorConfig())
  const databaseSafeMode = ref(true)
  const databaseAuditEnabled = ref(false)
  const databaseAuditStrict = ref(false)
  const databaseOperationLogEnabled = ref(true)
  const databaseAuditRules = ref({ ...DEFAULT_SQL_AUDIT_RULES })
  const sqlAuditRules = SQL_AUDIT_RULES
  const scriptTypes = ref<any[]>([])
  const shortcuts = ref(getDefaultShortcuts())
  const defaultShortcuts = getDefaultShortcuts()
  const shortcutEditor = ref({ visible: false, key: '', name: '', fallback: '' })

  function shortcutLabel(value) {
    if (!value) return ''
    return formatAccelerator(value, isMac) || value
  }

  function openShortcutEditor(key, name, fallback = '') {
    shortcutEditor.value = { visible: true, key, name, fallback: fallback || '' }
  }

  function closeShortcutEditor() {
    shortcutEditor.value = { ...shortcutEditor.value, visible: false }
  }

  function saveShortcut(accelerator) {
    const key = shortcutEditor.value.key
    if (!key || !accelerator) return
    shortcuts.value = { ...shortcuts.value, [key]: accelerator }
    closeShortcutEditor()
  }

  function clearShortcut(key) {
    shortcuts.value = { ...shortcuts.value, [key]: '' }
  }

  function canRestoreShortcut(key) {
    return !shortcuts.value[key] && Boolean(defaultShortcuts[key])
  }

  function restoreShortcut(key) {
    if (!defaultShortcuts[key]) return
    shortcuts.value = { ...shortcuts.value, [key]: defaultShortcuts[key] }
  }
  const proxyMode = ref('system')
  const proxyUrl = ref('')
  const proxyBypass = ref(DEFAULT_PROXY_BYPASS)
  const marketSources = ref({ ...DEFAULT_MARKET_SOURCES })
  const networkTestUrl = ref('https://clawhub.ai')
  const networkTesting = ref(false)
  const networkTestResult = ref(null)
  const proxyModeOptions = PROXY_MODE_OPTIONS
  const defaultUpdateFeed = UPDATE_FEED_DEFAULT_URL
  const proxyModeHint = computed(
    () => PROXY_MODE_OPTIONS.find((option) => option.value === proxyMode.value)?.hint || ''
  )
  const aiPersona = ref('')
  const aiTemperature = ref('')
  const scenarioPlanner = ref('')
  const scenarioCompression = ref('')
  const scenarioInline = ref('')
  const aiTimeout = ref('60')
  const aiTimeoutOptions = toSelectOptions(AI_TIMEOUT_OPTIONS)
  const retryAttempts = ref('2')
  const retryAttemptsOptions = toSelectOptions(AI_RETRY_ATTEMPTS_OPTIONS)
  const retryBaseDelay = ref('800')
  const retryBaseDelayOptions = toSelectOptions(AI_RETRY_BASE_DELAY_OPTIONS)
  const usageShow = ref(true)
  const aiMonthlyBudget = ref('')
  const aiCompressThreshold = ref('70')
  const aiCompressThresholdOptions = toSelectOptions(AI_COMPRESS_THRESHOLD_OPTIONS)
  const aiCompressKeepRecent = ref('6')
  const aiCompressKeepRecentOptions = toSelectOptions(AI_COMPRESS_KEEP_RECENT_OPTIONS)
  const aiMaxAttachments = ref('6')
  const aiMaxAttachmentOptions = toSelectOptions(AI_MAX_ATTACHMENT_OPTIONS)
  const aiMaxImageMb = ref('10')
  const aiMaxImageMbOptions = toSelectOptions(AI_MAX_IMAGE_MB_OPTIONS)
  const aiMaxTextKb = ref('256')
  const aiMaxTextKbOptions = toSelectOptions(AI_MAX_TEXT_KB_OPTIONS)
  const agentMaxIterations = ref('10')
  const agentMaxIterationsOptions = toSelectOptions(AI_AGENT_MAX_ITERATIONS_OPTIONS)
  const agentTimeoutMin = ref('5')
  const agentTimeoutMinOptions = toSelectOptions(AI_AGENT_TIMEOUT_MIN_OPTIONS)
  const agentPlanSteps = ref('8')
  const agentPlanStepsOptions = toSelectOptions(AI_AGENT_PLAN_STEPS_OPTIONS)
  const agentParallelTools = ref('4')
  const agentParallelToolsOptions = toSelectOptions(AI_AGENT_PARALLEL_TOOLS_OPTIONS)
  const toolResultMaxKb = ref('24')
  const toolResultMaxKbOptions = toSelectOptions(AI_TOOL_RESULT_MAX_KB_OPTIONS)
  const toolResultRunKb = ref('160')
  const toolResultRunKbOptions = toSelectOptions(AI_TOOL_RESULT_RUN_KB_OPTIONS)
  const toolResultRetentionDays = ref('7')
  const toolResultRetentionOptions = toSelectOptions(AI_TOOL_RESULT_RETENTION_OPTIONS)
  const aiPresets = AI_PRESETS
  const appliedPresetId = ref('')
  const databasePageSize = ref('100')
  const databasePageSizeOptions = toSelectOptions(DATABASE_PAGE_SIZE_OPTIONS)
  const databaseRefreshInterval = ref('5')
  const databaseRefreshIntervalOptions = toSelectOptions(DATABASE_REFRESH_INTERVAL_OPTIONS)
  const databaseTransferBatchSize = ref('1000')
  const databaseTransferBatchSizeOptions = toSelectOptions(DATABASE_TRANSFER_BATCH_SIZE_OPTIONS)
  const databaseHistoryLimit = ref('200')
  const databaseHistoryLimitOptions = toSelectOptions(DATABASE_HISTORY_LIMIT_OPTIONS)
  const databaseQueryTimeout = ref('0')
  const databaseQueryTimeoutOptions = toSelectOptions(DATABASE_QUERY_TIMEOUT_OPTIONS)
  const databaseQueryAutoLimit = ref(true)
  const databaseQueryLimitRows = ref('1000')
  const databaseQueryLimitRowsOptions = toSelectOptions(DATABASE_QUERY_LIMIT_OPTIONS)
  const databaseExportRows = ref('100000')
  const databaseExportRowsOptions = toSelectOptions(DATABASE_EXPORT_ROWS_OPTIONS)
  const databaseAuditMaxMb = ref('5')
  const databaseAuditMaxMbOptions = toSelectOptions(DATABASE_AUDIT_MAX_MB_OPTIONS)
  const databaseDefaultReadonly = ref(false)
  const databaseAutoReconnect = ref(true)
  const databasePausePollingHidden = ref(true)
  const databaseEditorFontSize = ref('13')
  const databaseEditorFontSizeOptions = toSelectOptions(DATABASE_EDITOR_FONT_SIZE_OPTIONS)
  const databaseEditorTabSize = ref('4')
  const databaseEditorTabSizeOptions = toSelectOptions(DATABASE_EDITOR_TAB_SIZE_OPTIONS)
  const databaseNullText = ref('NULL')
  const databaseNullTextOptions = toSelectOptions(DATABASE_NULL_TEXT_OPTIONS)
  const databaseDateFormat = ref('standard')
  const databaseDateFormatOptions = toSelectOptions(DATABASE_DATE_FORMAT_OPTIONS)
  const databaseRowDensity = ref('comfortable')
  const databaseRowDensityOptions = toSelectOptions(DATABASE_ROW_DENSITY_OPTIONS)
  const databaseStopOnError = ref(false)
  const databaseExactCount = ref(false)
  const databaseExportDelimiter = ref(',')
  const databaseExportDelimiterOptions = toSelectOptions(DATABASE_EXPORT_DELIMITER_OPTIONS)
  const databaseExportEncoding = ref('utf8')
  const databaseExportEncodingOptions = toSelectOptions(DATABASE_EXPORT_ENCODING_OPTIONS)
  const databaseExportHeader = ref(true)
  const databaseImportEncoding = ref('auto')
  const databaseImportEncodingOptions = toSelectOptions(DATABASE_IMPORT_ENCODING_OPTIONS)
  const databaseImportTransaction = ref(true)
  const toolPolicy = ref('all')
  const toolPolicyOptions = TOOL_POLICY_OPTIONS
  const toolPolicyHint = computed(
    () => TOOL_POLICY_OPTIONS.find((option) => option.value === toolPolicy.value)?.hint || ''
  )
  const toolLoadingMode = ref('core')
  const toolLoadingOptions = TOOL_LOADING_MODE_OPTIONS
  const toolLoadingHint = computed(
    () => TOOL_LOADING_MODE_OPTIONS.find((option) => option.value === toolLoadingMode.value)?.hint || ''
  )
  const aiToolAllowlist = ref<any[]>([])
  const aiMcpToolGrants = ref<any[]>([])
  const aiToolGrants = ref<any[]>([])
  const localPureMode = ref(false)
  const localCompression = ref(AI_LOCAL_COMPRESSION_DEFAULT)
  const localCompressionOptions = toSelectOptions(AI_LOCAL_COMPRESSION_OPTIONS)
  const localCompressionHint = computed(
    () => AI_LOCAL_COMPRESSION_OPTIONS.find((option) => option.value === localCompression.value)?.hint || ''
  )
  const localAllowTools = ref<any[]>([])
  const localBlockTools = ref<any[]>([])
  const version = ref('1.0.0')
  const author = ref('lov3smu')
  const databaseListRef = ref(null)
  const scriptTypeListRef = ref(null)
  const configDrag = ref({ list: '', enabled: false, from: -1, over: -1 })

  return {
    language,
    languageOptions,
    basePath,
    developerChName,
    developerEnName,
    textEditApp,
    autoUpdate,
    autoStart,
    logLevel,
    logLevelOptions,
    closeAction,
    closeActionOptions,
    updateCheckInterval,
    updateCheckIntervalOptions,
    recentToolsLimit,
    recentToolsLimitOptions,
    notificationItems,
    notificationChannelOptions,
    notifications,
    clipboardLimitOptions,
    clipboardSettings,
    clipboardPersist,
    clipboardMaxEntries,
    clipboardMaxEntriesModel,
    platform,
    editorPresets,
    textEditorOptions,
    databases,
    databaseEditor,
    databaseSafeMode,
    databaseAuditEnabled,
    databaseAuditStrict,
    databaseOperationLogEnabled,
    databaseAuditRules,
    sqlAuditRules,
    scriptTypes,
    shortcuts,
    defaultShortcuts,
    shortcutEditor,
    proxyMode,
    proxyUrl,
    proxyBypass,
    marketSources,
    networkTestUrl,
    networkTesting,
    networkTestResult,
    proxyModeOptions,
    defaultUpdateFeed,
    proxyModeHint,
    aiPersona,
    aiTemperature,
    scenarioPlanner,
    scenarioCompression,
    scenarioInline,
    aiTimeout,
    aiTimeoutOptions,
    retryAttempts,
    retryAttemptsOptions,
    retryBaseDelay,
    retryBaseDelayOptions,
    usageShow,
    aiMonthlyBudget,
    aiCompressThreshold,
    aiCompressThresholdOptions,
    aiCompressKeepRecent,
    aiCompressKeepRecentOptions,
    aiMaxAttachments,
    aiMaxAttachmentOptions,
    aiMaxImageMb,
    aiMaxImageMbOptions,
    aiMaxTextKb,
    aiMaxTextKbOptions,
    agentMaxIterations,
    agentMaxIterationsOptions,
    agentTimeoutMin,
    agentTimeoutMinOptions,
    agentPlanSteps,
    agentPlanStepsOptions,
    agentParallelTools,
    agentParallelToolsOptions,
    toolResultMaxKb,
    toolResultMaxKbOptions,
    toolResultRunKb,
    toolResultRunKbOptions,
    toolResultRetentionDays,
    toolResultRetentionOptions,
    aiPresets,
    appliedPresetId,
    databasePageSize,
    databasePageSizeOptions,
    databaseRefreshInterval,
    databaseRefreshIntervalOptions,
    databaseTransferBatchSize,
    databaseTransferBatchSizeOptions,
    databaseHistoryLimit,
    databaseHistoryLimitOptions,
    databaseQueryTimeout,
    databaseQueryTimeoutOptions,
    databaseQueryAutoLimit,
    databaseQueryLimitRows,
    databaseQueryLimitRowsOptions,
    databaseExportRows,
    databaseExportRowsOptions,
    databaseAuditMaxMb,
    databaseAuditMaxMbOptions,
    databaseDefaultReadonly,
    databaseAutoReconnect,
    databasePausePollingHidden,
    databaseEditorFontSize,
    databaseEditorFontSizeOptions,
    databaseEditorTabSize,
    databaseEditorTabSizeOptions,
    databaseNullText,
    databaseNullTextOptions,
    databaseDateFormat,
    databaseDateFormatOptions,
    databaseRowDensity,
    databaseRowDensityOptions,
    databaseStopOnError,
    databaseExactCount,
    databaseExportDelimiter,
    databaseExportDelimiterOptions,
    databaseExportEncoding,
    databaseExportEncodingOptions,
    databaseExportHeader,
    databaseImportEncoding,
    databaseImportEncodingOptions,
    databaseImportTransaction,
    toolPolicy,
    toolPolicyOptions,
    toolPolicyHint,
    toolLoadingMode,
    toolLoadingOptions,
    toolLoadingHint,
    aiToolAllowlist,
    aiMcpToolGrants,
    aiToolGrants,
    localPureMode,
    localCompression,
    localCompressionOptions,
    localCompressionHint,
    localAllowTools,
    localBlockTools,
    version,
    author,
    databaseListRef,
    scriptTypeListRef,
    configDrag,
    shortcutLabel,
    openShortcutEditor,
    closeShortcutEditor,
    saveShortcut,
    clearShortcut,
    canRestoreShortcut,
    restoreShortcut
  }
}
