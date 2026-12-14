import { nextTick, ref, computed, watch } from 'vue'
import { useAutoSaveConfig } from '@/composables'
import {
  getAiBudgetStatus,
  getConfig,
  onConfigChanged,
  onSettingsCloseRequested,
  patchConfig,
  reloadMenu,
  setAutoStart,
  windowClose
} from '@/ipc'
import { t } from '@/i18n'
import { DEFAULT_PROXY_BYPASS, isHttpUrl, isProxyUrl } from '@shared/network'
import {
  normalizeToolPolicy,
  normalizeToolLoading,
  normalizeAiTimeout,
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
  normalizeToolGrants,
  parseScenarioModel
} from '@shared/aiBehavior'
import { normalizeAiLocalConfig } from '@shared/aiLocal'
import { normalizeLogLevel } from '@shared/logLevels'
import { normalizeRecentToolsLimit } from '@shared/navTools'
import { normalizeMonthlyBudget } from '@shared/aiCost'
import { normalizeUpdateCheckInterval } from '@shared/updater'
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
import { normalizeDatabaseEditorConfig } from '@shared/databaseEditor'
import { mergeAutoSaveConfig } from './autoSaveExternalMerge'
import { createAutoSaveExternalEntries, hasAutoSaveConfigSection, type AutoSaveKind } from './autoSaveExternalEntries'

export function createAutoSaveState(deps) {
  const {
    io,
    modelPersistence,
    showError,
    activeTab,
    agentMaxIterations,
    agentParallelTools,
    agentPlanSteps,
    agentTimeoutMin,
    aiCompressKeepRecent,
    aiCompressThreshold,
    aiMaxAttachments,
    aiMaxImageMb,
    aiMaxTextKb,
    aiMcpToolGrants,
    aiMonthlyBudget,
    aiPersona,
    aiTemperature,
    aiTimeout,
    aiToolAllowlist,
    aiToolGrants,
    autoStart,
    autoUpdate,
    basePath,
    backgroundBlur,
    backgroundImage,
    backgroundOpacity,
    backgroundSize,
    contentWidth,
    fontFamily,
    fontSize,
    theme,
    themeStyle,
    clipboardMaxEntries,
    clipboardPersist,
    closeAction,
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
    language,
    localAllowTools,
    localBlockTools,
    localCompression,
    localPureMode,
    logLevel,
    marketSources,
    notifications,
    proxyBypass,
    proxyMode,
    proxyUrl,
    recentToolsLimit,
    retryAttempts,
    retryBaseDelay,
    scenarioCompression,
    scenarioInline,
    scenarioPlanner,
    scriptTypes,
    shortcuts,
    textEditApp,
    toolLoadingMode,
    toolPolicy,
    toolResultMaxKb,
    toolResultRetentionDays,
    toolResultRunKb,
    updateCheckInterval,
    usageShow,
    aiProvider,
    aiProviderModel,
    aiModels,
    aiProviders,
    modelConfigs,
    initialModelConfigs,
    modelConfigSources,
    cloneModelConfig,
    cloneModelMap,
    normalizeModelList,
    fallbackEnabled,
    fallbackModels
  } = deps

  const aiBudgetStatus = ref(null)

  function getSqlGroupError() {
    databases.value.forEach((db) => (db.error = false))
    scriptTypes.value.forEach((st) => (st.error = false))

    const dbNames: any[] = []
    for (const db of databases.value) {
      const name = db.name.trim()
      if (!name) {
        db.error = true
        return t('数据库名称不能为空')
      }
      if (dbNames.includes(name)) {
        db.error = true
        return t('数据库名称 "{name}" 重复', { name })
      }
      dbNames.push(name)
    }

    const typeNames: any[] = []
    for (const st of scriptTypes.value) {
      const name = st.name.trim()
      if (!name) {
        st.error = true
        return t('脚本类型名称不能为空')
      }
      if (typeNames.includes(name)) {
        st.error = true
        return t('脚本类型名称 "{name}" 重复', { name })
      }
      typeNames.push(name)
    }

    return ''
  }

  function normalizedFallbackModels() {
    return fallbackModels.value.map((entry) => String(entry || '').trim()).filter(Boolean)
  }

  function getModelGroupError() {
    const entries = normalizedFallbackModels()
    if (entries.length > 5) return t('备用模型最多配置 5 个')
    const seen = new Set()
    for (const entry of entries) {
      const parsed = parseScenarioModel(entry)
      if (!parsed) return t('备用模型格式无效：{entry}（应为 provider:model）', { entry })
      if (!aiProviders.value.some((provider) => provider.type === parsed.provider)) {
        return t('备用模型包含未知服务商：{provider}', { provider: parsed.provider })
      }
      if (seen.has(entry)) return t('备用模型重复：{entry}', { entry })
      seen.add(entry)
    }
    return ''
  }

  function getAssistantGroupError() {
    if (scenarioPlanner.value.trim() && !parseScenarioModel(scenarioPlanner.value.trim())) {
      return t('任务规划模型格式无效（应为 provider:model）')
    }
    if (scenarioCompression.value.trim() && !parseScenarioModel(scenarioCompression.value.trim())) {
      return t('上下文压缩模型格式无效（应为 provider:model）')
    }
    if (scenarioInline.value.trim() && !parseScenarioModel(scenarioInline.value.trim())) {
      return t('就地 AI 模型格式无效（应为 provider:model）')
    }
    if (aiTemperature.value !== '') {
      const temperature = Number(aiTemperature.value)
      if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
        return t('温度必须在 0 到 2 之间，或留空使用默认值')
      }
    }
    return ''
  }

  function getNetworkGroupError() {
    if (proxyMode.value === 'manual') {
      if (!proxyUrl.value.trim()) return t('手动代理模式需要填写代理地址')
      if (!isProxyUrl(proxyUrl.value.trim())) {
        return t('代理地址必须是有效的 http:// 、https:// 或 socks5:// 地址')
      }
    }
    for (const [key, label] of [
      ['clawhub', t('ClawHub 地址')],
      ['mcp_registry', t('MCP 类型注册表')],
      ['update_feed', t('更新源')]
    ]) {
      const value = String(marketSources.value[key] || '').trim()
      if (value && !isHttpUrl(value)) return t('{label} 必须是有效的 http(s) 地址', { label: t(label) })
    }
    return ''
  }

  function getAutoSaveError(kind) {
    if (kind === 'sql') return getSqlGroupError()
    if (kind === 'model') return getModelGroupError()
    if (kind === 'assistant') return getAssistantGroupError()
    if (kind === 'network') return getNetworkGroupError()
    return ''
  }

  async function refreshAiBudgetStatus() {
    try {
      const status = await getAiBudgetStatus()
      aiBudgetStatus.value = status && typeof status === 'object' ? status : null
    } catch {
      aiBudgetStatus.value = null
    }
  }

  function buildAutoSavePayload(kind) {
    if (kind === 'general') {
      return {
        app: {
          auto_start: autoStart.value,
          close_action: closeAction.value,
          recent_tools_limit: normalizeRecentToolsLimit(recentToolsLimit.value),
          log_level: normalizeLogLevel(logLevel.value)
        },
        update: {
          auto_update: autoUpdate.value,
          check_interval: normalizeUpdateCheckInterval(updateCheckInterval.value)
        },
        appearance: {
          theme: theme.value,
          theme_style: themeStyle.value,
          font_size: fontSize.value,
          font_family: fontFamily.value,
          content_width: contentWidth.value,
          background_image: backgroundImage.value,
          background_size: backgroundSize.value,
          background_opacity: backgroundOpacity.value,
          background_blur: backgroundBlur.value,
          language: language.value
        },
        notifications: { ...notifications.value },
        clipboard_history: {
          persist: clipboardPersist.value,
          max_entries: Number(clipboardMaxEntries.value)
        }
      }
    }
    if (kind === 'model') {
      return {
        ai: {
          provider: aiProvider.value,
          timeout: normalizeAiTimeout(aiTimeout.value),
          retry: {
            attempts: Number(retryAttempts.value),
            base_delay_ms: Number(retryBaseDelay.value)
          },
          monthly_budget: normalizeMonthlyBudget(aiMonthlyBudget.value),
          fallback: {
            enabled: fallbackEnabled.value,
            models: normalizedFallbackModels()
          }
        }
      }
    }
    if (kind === 'assistant') {
      return {
        ai: {
          persona: aiPersona.value.trim(),
          temperature: aiTemperature.value === '' ? null : Number(aiTemperature.value),
          usage: { show: usageShow.value },
          context: {
            compress_threshold: normalizeAiCompressThreshold(aiCompressThreshold.value),
            keep_recent: normalizeAiCompressKeepRecent(aiCompressKeepRecent.value)
          },
          attachments: {
            max_count: normalizeAiMaxAttachments(aiMaxAttachments.value),
            max_image_mb: normalizeAiMaxImageMb(aiMaxImageMb.value),
            max_text_kb: normalizeAiMaxTextKb(aiMaxTextKb.value)
          },
          agent: {
            max_iterations: normalizeAiAgentMaxIterations(agentMaxIterations.value),
            timeout_min: normalizeAiAgentTimeoutMin(agentTimeoutMin.value),
            max_plan_steps: normalizeAiAgentPlanSteps(agentPlanSteps.value),
            max_parallel_tools: normalizeAiAgentParallelTools(agentParallelTools.value),
            scenario_models: {
              planner: scenarioPlanner.value.trim(),
              compression: scenarioCompression.value.trim(),
              inline: scenarioInline.value.trim()
            },
            tool_policy: normalizeToolPolicy(toolPolicy.value),
            tool_loading: normalizeToolLoading(toolLoadingMode.value),
            tool_allowlist: normalizeToolAllowlist(aiToolAllowlist.value),
            mcp_tool_grants: normalizeMcpToolGrants(aiMcpToolGrants.value),
            tool_grants: normalizeToolGrants(aiToolGrants.value)
          },
          local: normalizeAiLocalConfig({
            pure_mode: localPureMode.value,
            compression: localCompression.value,
            allow_tools: localAllowTools.value,
            block_tools: localBlockTools.value
          }),
          tool_result: {
            max_kb: normalizeAiToolResultMaxKb(toolResultMaxKb.value),
            run_kb: normalizeAiToolResultRunKb(toolResultRunKb.value),
            retention_days: normalizeAiToolResultRetentionDays(toolResultRetentionDays.value)
          }
        }
      }
    }
    if (kind === 'database') {
      return {
        database: {
          safe_mode: databaseSafeMode.value,
          audit: {
            enabled: databaseAuditEnabled.value,
            strict: databaseAuditStrict.value,
            rules: { ...databaseAuditRules.value }
          },
          operation_log_enabled: databaseOperationLogEnabled.value,
          page_size: normalizeDatabasePageSize(databasePageSize.value),
          refresh_interval: normalizeDatabaseRefreshInterval(databaseRefreshInterval.value),
          transfer_batch_size: normalizeDatabaseTransferBatchSize(databaseTransferBatchSize.value),
          history_limit: normalizeDatabaseHistoryLimit(databaseHistoryLimit.value),
          query_timeout: normalizeDatabaseQueryTimeout(databaseQueryTimeout.value),
          query_auto_limit: databaseQueryAutoLimit.value,
          query_limit_rows: normalizeDatabaseQueryLimit(databaseQueryLimitRows.value),
          export_default_rows: normalizeDatabaseExportRows(databaseExportRows.value),
          export_delimiter: normalizeDatabaseExportDelimiter(databaseExportDelimiter.value),
          export_encoding: normalizeDatabaseExportEncoding(databaseExportEncoding.value),
          export_header: databaseExportHeader.value,
          import_encoding: normalizeDatabaseImportEncoding(databaseImportEncoding.value),
          import_transaction: databaseImportTransaction.value,
          null_text: normalizeDatabaseNullText(databaseNullText.value),
          date_format: normalizeDatabaseDateFormat(databaseDateFormat.value),
          row_density: normalizeDatabaseRowDensity(databaseRowDensity.value),
          stop_on_error: databaseStopOnError.value,
          exact_count: databaseExactCount.value,
          audit_max_mb: normalizeDatabaseAuditMaxMb(databaseAuditMaxMb.value),
          default_readonly: databaseDefaultReadonly.value,
          auto_reconnect: databaseAutoReconnect.value,
          pause_polling_hidden: databasePausePollingHidden.value,
          editor: {
            ...databaseEditor.value,
            font_size: normalizeDatabaseEditorConfig({ font_size: databaseEditorFontSize.value }).font_size,
            tab_size: normalizeDatabaseEditorConfig({ tab_size: databaseEditorTabSize.value }).tab_size
          }
        }
      }
    }
    if (kind === 'sql') {
      return {
        sql_generator: {
          base_path: basePath.value,
          developer: {
            ch_name: developerChName.value,
            en_name: developerEnName.value
          },
          text_edit_app: textEditApp.value,
          databases: databases.value.map((db) => db.name.trim()).filter(Boolean),
          script_types: scriptTypes.value
            .map((st) => ({
              name: st.name.trim(),
              description: st.description.trim()
            }))
            .filter((st) => st.name)
        }
      }
    }
    if (kind === 'network') {
      return {
        network: {
          proxy: {
            mode: proxyMode.value,
            url: proxyUrl.value.trim(),
            bypass: proxyBypass.value.trim() || DEFAULT_PROXY_BYPASS
          },
          market_sources: {
            clawhub: marketSources.value.clawhub.trim(),
            mcp_registry: marketSources.value.mcp_registry.trim(),
            update_feed: marketSources.value.update_feed.trim()
          }
        }
      }
    }
    if (kind === 'shortcuts') {
      return { app: { shortcuts: { ...shortcuts.value } } }
    }
    return null
  }

  const AUTO_SAVE_KINDS: AutoSaveKind[] = ['general', 'model', 'assistant', 'database', 'sql', 'network', 'shortcuts']
  const AUTO_SAVE_KIND_BY_TAB = {
    general: 'general',
    appearance: 'general',
    api: 'model',
    assistant: 'assistant',
    network: 'network',
    'database-client': 'database',
    'sql-generator': 'sql',
    shortcuts: 'shortcuts'
  }

  function autoSaveKind() {
    return AUTO_SAVE_KIND_BY_TAB[activeTab.value] || ''
  }

  let externalConfigSyncChain: Promise<void> = Promise.resolve()

  const {
    schedule: scheduleAutoSave,
    flush: flushAutoSave,
    onFocusOut: onSettingsFocusOut,
    enqueue: enqueueAutoSave,
    markReady: markAutoSaveReady,
    isReady: isAutoSaveReady,
    seedSavedStates: seedAutoSaveStates,
    getSavedState,
    setSavedState
  } = useAutoSaveConfig({
    getKind: autoSaveKind,
    buildPayload: buildAutoSavePayload,
    getError: getAutoSaveError,
    beforeFlush: () => externalConfigSyncChain,
    save: (payload, kind) => {
      const saved = getSavedState(kind)
      return patchConfig(payload, saved ? JSON.parse(saved) : undefined)
    },
    showError,
    onSaved: async (kind, payload) => {
      if (kind === 'general' && payload.app.auto_start !== io.lastAutoStart) {
        io.lastAutoStart = payload.app.auto_start
        await setAutoStart(payload.app.auto_start)
      }
      if (kind === 'shortcuts') await reloadMenu()
    }
  })
  const externalEntries = createAutoSaveExternalEntries(deps)

  modelPersistence.bind({
    flush: () => flushAutoSave(false),
    enqueue: enqueueAutoSave,
    getSavedModelState: () => {
      const saved = getSavedState('model')
      if (!saved) return undefined
      try {
        return JSON.parse(saved)
      } catch {
        return undefined
      }
    }
  })
  let suppressChatModelSelection = false

  function readChatModelSelection() {
    const value = aiProviderModel.value
    const parsed = parseScenarioModel(value)
    if (!parsed) return null
    const config = modelConfigs.value[parsed.provider]
    if (!config) return null
    const models = normalizeModelList(config.models)
    if (!models.some((model) => model.id === parsed.model)) return null
    const stateKey = JSON.stringify([parsed.provider, parsed.model, models.map((model) => model.id)])
    return { parsed, models, stateKey }
  }

  async function persistChatModelSelection() {
    if (!isAutoSaveReady()) return
    if (suppressChatModelSelection) return
    const pending = readChatModelSelection()
    if (!pending || io.lastChatModelState === pending.stateKey) return
    try {
      await modelPersistence.run(async () => {
        const selection = readChatModelSelection()
        if (!selection || io.lastChatModelState === selection.stateKey) return
        const { parsed, models, stateKey } = selection

        const savedModelState = modelPersistence.getSavedModelState()
        const baselineProvider = savedModelState?.ai?.provider ?? aiProvider.value
        const baselineModels = cloneModelMap()
        const nextConfig = { default: parsed.model, models }
        const nextModels = { ...baselineModels, [parsed.provider]: nextConfig }
        const success = await patchConfig(
          { ai: { provider: parsed.provider, models: nextModels } },
          { ai: { provider: baselineProvider, models: baselineModels } }
        )
        if (!success) return
        aiModels.value = nextModels
        initialModelConfigs.value = {
          ...initialModelConfigs.value,
          [parsed.provider]: cloneModelConfig(nextConfig)
        }
        modelConfigSources.value = { ...modelConfigSources.value, [parsed.provider]: 'config' }
        io.lastChatModelState = stateKey
      })
    } catch (e) {
      showError(t('保存失败: {error}', { error: e.message }))
    }
  }

  const autoSaveSignature = computed(() =>
    JSON.stringify([
      autoUpdate.value,
      autoStart.value,
      logLevel.value,
      closeAction.value,
      updateCheckInterval.value,
      recentToolsLimit.value,
      notifications.value,
      clipboardPersist.value,
      clipboardMaxEntries.value,
      theme.value,
      themeStyle.value,
      fontSize.value,
      fontFamily.value,
      contentWidth.value,
      backgroundImage.value,
      backgroundSize.value,
      backgroundOpacity.value,
      backgroundBlur.value,
      language.value,
      aiTimeout.value,
      retryAttempts.value,
      retryBaseDelay.value,
      aiMonthlyBudget.value,
      usageShow.value,
      fallbackEnabled.value,
      fallbackModels.value,
      aiPersona.value,
      aiTemperature.value,
      scenarioPlanner.value,
      scenarioCompression.value,
      scenarioInline.value,
      aiCompressThreshold.value,
      aiCompressKeepRecent.value,
      aiMaxAttachments.value,
      aiMaxImageMb.value,
      aiMaxTextKb.value,
      agentMaxIterations.value,
      agentTimeoutMin.value,
      agentPlanSteps.value,
      agentParallelTools.value,
      toolResultMaxKb.value,
      toolResultRunKb.value,
      toolResultRetentionDays.value,
      toolPolicy.value,
      toolLoadingMode.value,
      aiToolAllowlist.value,
      aiMcpToolGrants.value,
      aiToolGrants.value,
      localPureMode.value,
      localCompression.value,
      localAllowTools.value,
      localBlockTools.value,
      databasePageSize.value,
      databaseRefreshInterval.value,
      databaseTransferBatchSize.value,
      databaseHistoryLimit.value,
      databaseQueryTimeout.value,
      databaseQueryAutoLimit.value,
      databaseQueryLimitRows.value,
      databaseExportRows.value,
      databaseExportDelimiter.value,
      databaseExportEncoding.value,
      databaseExportHeader.value,
      databaseImportEncoding.value,
      databaseImportTransaction.value,
      databaseNullText.value,
      databaseDateFormat.value,
      databaseRowDensity.value,
      databaseStopOnError.value,
      databaseExactCount.value,
      databaseAuditMaxMb.value,
      databaseDefaultReadonly.value,
      databaseAutoReconnect.value,
      databasePausePollingHidden.value,
      databaseEditorFontSize.value,
      databaseEditorTabSize.value,
      databaseSafeMode.value,
      databaseAuditEnabled.value,
      databaseAuditStrict.value,
      databaseOperationLogEnabled.value,
      databaseAuditRules.value,
      databaseEditor.value,
      basePath.value,
      developerChName.value,
      developerEnName.value,
      textEditApp.value,
      databases.value,
      scriptTypes.value,
      proxyMode.value,
      proxyUrl.value,
      proxyBypass.value,
      marketSources.value,
      shortcuts.value
    ])
  )

  watch(autoSaveSignature, () => scheduleAutoSave())
  watch(aiProviderModel, () => {
    void persistChatModelSelection()
  })

  async function mergeExternalConfig(config: any) {
    suppressChatModelSelection = true
    try {
      for (const kind of AUTO_SAVE_KINDS) {
        if (!hasAutoSaveConfigSection(kind, config)) continue
        const savedState = getSavedState(kind)
        if (!savedState) continue
        let baseline
        try {
          baseline = JSON.parse(savedState)
        } catch {
          continue
        }
        const local = buildAutoSavePayload(kind)
        if (!local) continue
        const entries = externalEntries[kind]
        if (!entries) continue
        const { externalPayload } = mergeAutoSaveConfig({ baseline, local, entries, config })
        setSavedState(kind, externalPayload)
      }
    } finally {
      await nextTick()
      suppressChatModelSelection = false
    }
  }

  let externalConfigWatchDisposed = false

  function syncExternalConfig() {
    if (!isAutoSaveReady() || externalConfigWatchDisposed) return Promise.resolve()
    externalConfigSyncChain = externalConfigSyncChain.then(async () => {
      if (!isAutoSaveReady() || externalConfigWatchDisposed) return
      try {
        const config = await getConfig()
        if (!isAutoSaveReady() || externalConfigWatchDisposed) return
        await mergeExternalConfig(config)
      } catch {
        // Keep the current local snapshot when the external config cannot be read; the next event retries.
      }
    })
    return externalConfigSyncChain
  }

  const removeConfigWatcher = onConfigChanged(() => syncExternalConfig())

  function disposeExternalConfigWatch() {
    externalConfigWatchDisposed = true
    if (typeof removeConfigWatcher === 'function') removeConfigWatcher()
  }

  let settingsCloseInProgress = false
  async function handleSettingsCloseRequest() {
    if (settingsCloseInProgress) return
    settingsCloseInProgress = true
    try {
      await externalConfigSyncChain
      await flushAutoSave(true)
    } finally {
      settingsCloseInProgress = false
      void windowClose()
    }
  }

  const removeSettingsCloseListener = onSettingsCloseRequested(() => handleSettingsCloseRequest())

  function disposeSettingsCloseListener() {
    if (typeof removeSettingsCloseListener === 'function') removeSettingsCloseListener()
  }

  return {
    AUTO_SAVE_KINDS,
    autoSaveKind,
    autoSaveSignature,
    aiBudgetStatus,
    buildAutoSavePayload,
    enqueueAutoSave,
    disposeExternalConfigWatch,
    disposeSettingsCloseListener,
    flushAutoSave,
    getAssistantGroupError,
    getAutoSaveError,
    getModelGroupError,
    getNetworkGroupError,
    getSqlGroupError,
    io,
    isAutoSaveReady,
    markAutoSaveReady,
    onSettingsFocusOut,
    persistChatModelSelection,
    refreshAiBudgetStatus,
    scheduleAutoSave,
    seedAutoSaveStates
  }
}
