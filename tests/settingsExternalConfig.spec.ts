// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, reactive } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { normalizeToolPolicy } from '@shared/aiBehavior'
import { ALL_SHORTCUT_KEYS } from '@shared/shortcutActions'
import { NOTIFICATION_KEYS } from '@shared/notifications'
import { SQL_AUDIT_RULES } from '@shared/sqlAudit'
import { DATABASE_EDITOR_BOOLEAN_KEYS } from '@shared/databaseEditor'
import * as ipc from '@/ipc'
import { createSettingsState } from '@/views/settings/settingsState'

const configLoader = vi.hoisted(() => ({
  loadSettingsConfig: vi.fn(async (deps: any) => {
    deps.initTabFromQuery()
    deps.seedAutoSaveStates(deps.AUTO_SAVE_KINDS)
    deps.markAutoSaveReady()
  })
}))

vi.mock('@/views/settings/state/configLoader', () => configLoader)

vi.mock('@/ipc', async (importOriginal) => {
  const actual = await importOriginal<Record<string, any>>()
  const mocked: Record<string, any> = {}
  for (const [key, value] of Object.entries(actual)) {
    mocked[key] = typeof value === 'function' ? vi.fn() : value
  }
  mocked.platform = 'linux'
  return mocked
})

const mountedWrappers: Array<{ wrapper: any }> = []
let configChangedHandler: (() => any) | null = null
const removeConfigWatcher = vi.fn()

function deferred<T>() {
  let resolve!: (_value: T | PromiseLike<T>) => void
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

function mountSettings(query: Record<string, any> = {}) {
  let state: any = null
  const route = reactive({ query: { ...query } })
  const router = { replace: vi.fn(async () => undefined) }
  const wrapper = mount(
    defineComponent({
      setup() {
        state = createSettingsState({ route, router })
        return () => h('div')
      }
    })
  )
  mountedWrappers.push({ wrapper })
  return { state, route, router, wrapper }
}

function createConfigFromState(state: any) {
  return {
    app: {
      auto_start: state.autoStart.value,
      close_action: state.closeAction.value,
      recent_tools_limit: Number(state.recentToolsLimit.value),
      log_level: state.logLevel.value,
      shortcuts: { ...state.shortcuts.value }
    },
    update: {
      auto_update: state.autoUpdate.value,
      check_interval: Number(state.updateCheckInterval.value)
    },
    appearance: {
      theme: state.theme.value,
      theme_style: state.themeStyle.value,
      font_size: state.fontSize.value,
      font_family: state.fontFamily.value,
      content_width: state.contentWidth.value,
      background_image: state.backgroundImage.value,
      background_size: state.backgroundSize.value,
      background_opacity: state.backgroundOpacity.value,
      background_blur: state.backgroundBlur.value,
      language: state.language.value
    },
    notifications: { ...state.notifications.value },
    clipboard_history: {
      persist: state.clipboardPersist.value,
      max_entries: Number(state.clipboardMaxEntriesModel.value)
    },
    ai: {
      provider: state.aiProvider.value,
      timeout: Number(state.aiTimeout.value),
      retry: {
        attempts: Number(state.retryAttempts.value),
        baseDelayMs: Number(state.retryBaseDelay.value)
      },
      monthly_budget: Number(state.aiMonthlyBudget.value || 0),
      fallback: {
        enabled: state.fallbackEnabled.value,
        models: [...state.fallbackModels.value]
      },
      persona: state.aiPersona.value,
      temperature: state.aiTemperature.value === '' ? null : Number(state.aiTemperature.value),
      usage: { show: state.usageShow.value },
      context: {
        compress_threshold: Number(state.aiCompressThreshold.value),
        keep_recent: Number(state.aiCompressKeepRecent.value)
      },
      attachments: {
        max_count: Number(state.aiMaxAttachments.value),
        max_image_mb: Number(state.aiMaxImageMb.value),
        max_text_kb: Number(state.aiMaxTextKb.value)
      },
      agent: {
        max_iterations: Number(state.agentMaxIterations.value),
        timeout_min: Number(state.agentTimeoutMin.value),
        max_plan_steps: Number(state.agentPlanSteps.value),
        max_parallel_tools: Number(state.agentParallelTools.value),
        scenario_models: {
          planner: state.scenarioPlanner.value,
          compression: state.scenarioCompression.value,
          inline: state.scenarioInline.value
        },
        tool_policy: normalizeToolPolicy(state.toolPolicy.value),
        tool_loading: state.toolLoadingMode.value,
        tool_allowlist: [...state.aiToolAllowlist.value],
        mcp_tool_grants: [...state.aiMcpToolGrants.value],
        tool_grants: [...state.aiToolGrants.value]
      },
      local: {
        pure_mode: state.localPureMode.value,
        compression: state.localCompression.value,
        allow_tools: [...state.localAllowTools.value],
        block_tools: [...state.localBlockTools.value]
      },
      tool_result: {
        max_kb: Number(state.toolResultMaxKb.value),
        run_kb: Number(state.toolResultRunKb.value),
        retention_days: Number(state.toolResultRetentionDays.value)
      }
    },
    database: {
      safe_mode: state.databaseSafeMode.value,
      page_size: Number(state.databasePageSize.value),
      refresh_interval: Number(state.databaseRefreshInterval.value),
      transfer_batch_size: Number(state.databaseTransferBatchSize.value),
      history_limit: Number(state.databaseHistoryLimit.value),
      query_timeout: Number(state.databaseQueryTimeout.value),
      query_auto_limit: state.databaseQueryAutoLimit.value,
      query_limit_rows: Number(state.databaseQueryLimitRows.value),
      export_default_rows: Number(state.databaseExportRows.value),
      export_delimiter: state.databaseExportDelimiter.value,
      export_encoding: state.databaseExportEncoding.value,
      export_header: state.databaseExportHeader.value,
      import_encoding: state.databaseImportEncoding.value,
      import_transaction: state.databaseImportTransaction.value,
      null_text: state.databaseNullText.value,
      date_format: state.databaseDateFormat.value,
      row_density: state.databaseRowDensity.value,
      stop_on_error: state.databaseStopOnError.value,
      exact_count: state.databaseExactCount.value,
      audit_max_mb: Number(state.databaseAuditMaxMb.value),
      default_readonly: state.databaseDefaultReadonly.value,
      auto_reconnect: state.databaseAutoReconnect.value,
      pause_polling_hidden: state.databasePausePollingHidden.value,
      audit: {
        enabled: state.databaseAuditEnabled.value,
        strict: state.databaseAuditStrict.value,
        rules: { ...state.databaseAuditRules.value }
      },
      operation_log_enabled: state.databaseOperationLogEnabled.value,
      editor: {
        ...state.databaseEditor.value,
        font_size: Number(state.databaseEditorFontSize.value),
        tab_size: Number(state.databaseEditorTabSize.value)
      }
    },
    sql_generator: {
      base_path: state.basePath.value,
      developer: {
        ch_name: state.developerChName.value,
        en_name: state.developerEnName.value
      },
      text_edit_app: state.textEditApp.value,
      databases: state.databases.value.map((item: any) => item.name),
      script_types: state.scriptTypes.value.map((item: any) => ({
        name: item.name,
        description: item.description || ''
      }))
    },
    network: {
      proxy: {
        mode: state.proxyMode.value,
        url: state.proxyUrl.value,
        bypass: state.proxyBypass.value
      },
      market_sources: { ...state.marketSources.value }
    }
  }
}

async function applyExternalConfig(config: any) {
  vi.mocked(ipc.getConfig).mockResolvedValue(config)
  expect(configChangedHandler).not.toBeNull()
  await configChangedHandler?.()
  await nextTick()
  await flushPromises()
}

describe('settings external config merge', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    configChangedHandler = null
    removeConfigWatcher.mockClear()
    vi.mocked(ipc.onConfigChanged).mockImplementation((handler: any) => {
      configChangedHandler = handler
      return removeConfigWatcher
    })
    vi.mocked(ipc.patchConfig).mockResolvedValue(true)
    vi.mocked(ipc.reloadConfig).mockResolvedValue(undefined)
    vi.mocked(ipc.getAiProviders).mockResolvedValue([])
    vi.mocked(ipc.getConfig).mockResolvedValue(undefined as any)
  })

  afterEach(async () => {
    for (const { wrapper } of mountedWrappers.splice(0)) wrapper.unmount()
    await flushPromises()
  })

  it('applies external clean fields and advances the baseline without saving them back', async () => {
    const harness = mountSettings({ tab: 'general' })
    await flushPromises()
    const nextAutoUpdate = !harness.state.autoUpdate.value
    const config = createConfigFromState(harness.state)
    config.update.auto_update = nextAutoUpdate

    vi.mocked(ipc.patchConfig).mockClear()
    await applyExternalConfig(config)

    expect(harness.state.autoUpdate.value).toBe(nextAutoUpdate)

    vi.mocked(ipc.patchConfig).mockClear()
    harness.state.selectTab('api')
    await flushPromises()
    expect(ipc.patchConfig).not.toHaveBeenCalled()
  })

  it('refreshes the clipboard limit display from external config even with an invalid local draft', async () => {
    const harness = mountSettings({ tab: 'general' })
    await flushPromises()
    const config = createConfigFromState(harness.state)
    harness.state.clipboardMaxEntriesModel.value = 'oops'

    config.clipboard_history.max_entries = 1000
    await applyExternalConfig(config)

    expect(harness.state.clipboardMaxEntriesModel.value).toBe('1000')
  })

  it('keeps a locally edited field when the same field changed externally and refreshes other fields', async () => {
    const harness = mountSettings({ tab: 'api' })
    await flushPromises()
    harness.state.aiTimeout.value = '120'
    await nextTick()

    const config = createConfigFromState(harness.state)
    config.ai.timeout = 90
    config.ai.monthly_budget = 25
    await applyExternalConfig(config)

    expect(harness.state.aiTimeout.value).toBe('120')
    expect(harness.state.aiMonthlyBudget.value).toBe('25')

    vi.mocked(ipc.patchConfig).mockClear()
    harness.state.selectTab('general')
    await flushPromises()
    expect(ipc.patchConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        ai: expect.objectContaining({ timeout: 120, monthly_budget: 25 })
      }),
      expect.anything()
    )
  })

  it('leaves explicit provider card drafts untouched when external config changes', async () => {
    const harness = mountSettings({ tab: 'api' })
    await flushPromises()
    harness.state.aiApiKeys.value = { ...harness.state.aiApiKeys.value, openai: 'sk-draft' }
    harness.state.aiBaseUrls.value = { ...harness.state.aiBaseUrls.value, openai: 'https://draft.example/v1' }
    harness.state.modelConfigs.value = {
      ...harness.state.modelConfigs.value,
      openai: {
        default: 'draft-model',
        models: [{ id: 'draft-model', name: 'Draft Model', inputTypes: ['text'] }]
      }
    }
    const pendingProvidersBefore = { ...harness.state.pendingProviders.value }

    const config = createConfigFromState(harness.state)
    config.update.auto_update = !harness.state.autoUpdate.value
    config.ai.keys = { ...config.ai.keys, openai: 'sk-external' }
    config.ai.base_urls = { ...config.ai.base_urls, openai: 'https://external.example/v1' }
    config.ai.models = {
      ...config.ai.models,
      openai: { default: 'external-model', models: [{ id: 'external-model', name: 'External Model' }] }
    }
    await applyExternalConfig(config)

    expect(harness.state.autoUpdate.value).toBe(config.update.auto_update)
    expect(harness.state.aiApiKeys.value.openai).toBe('sk-draft')
    expect(harness.state.aiBaseUrls.value.openai).toBe('https://draft.example/v1')
    expect(harness.state.modelConfigs.value.openai.default).toBe('draft-model')
    expect(harness.state.pendingProviders.value).toEqual(pendingProvidersBefore)
  })

  it('does not persist a chat model selection when external config changes the default provider', async () => {
    const harness = mountSettings({ tab: 'api' })
    await flushPromises()
    harness.state.modelConfigs.value = {
      ...harness.state.modelConfigs.value,
      openai: {
        default: 'gpt-4o',
        models: [{ id: 'gpt-4o', name: 'GPT-4o', inputTypes: ['text'] }]
      }
    }
    const config = createConfigFromState(harness.state)
    config.ai.provider = 'openai'
    vi.mocked(ipc.patchConfig).mockClear()

    await applyExternalConfig(config)

    expect(harness.state.aiProvider.value).toBe('openai')
    expect(ipc.patchConfig).not.toHaveBeenCalled()
  })

  it('ignores auto-save sections that are incomplete in the external config', async () => {
    const harness = mountSettings({ tab: 'api' })
    await flushPromises()
    const timeoutBefore = harness.state.aiTimeout.value
    const nextAutoUpdate = !harness.state.autoUpdate.value
    const config = createConfigFromState(harness.state)
    delete (config as any).ai
    delete (config as any).database
    delete (config as any).sql_generator
    delete (config as any).network
    config.update.auto_update = nextAutoUpdate

    await applyExternalConfig(config)

    expect(harness.state.autoUpdate.value).toBe(nextAutoUpdate)
    expect(harness.state.aiTimeout.value).toBe(timeoutBefore)
  })

  it('merges external changes for the remaining auto-save kinds without changing their other fields', async () => {
    const harness = mountSettings({ tab: 'general' })
    await flushPromises()
    const originalToolPolicy = harness.state.toolPolicy.value
    const originalToolAllowlist = [...harness.state.aiToolAllowlist.value]
    const originalMcpGrants = [...harness.state.aiMcpToolGrants.value]
    const originalToolGrants = [...harness.state.aiToolGrants.value]
    const shortcutKey = Object.keys(harness.state.shortcuts.value)[0]
    const nextShortcut =
      harness.state.shortcuts.value[shortcutKey] === 'CmdOrCtrl+Alt+9' ? 'CmdOrCtrl+Alt+8' : 'CmdOrCtrl+Alt+9'

    const config = createConfigFromState(harness.state)
    config.ai.tool_result.retention_days = 30
    config.database.page_size = 200
    config.sql_generator.developer.ch_name = 'Team'
    config.network.proxy.url = 'http://127.0.0.1:7890'
    config.app.shortcuts = { ...config.app.shortcuts, [shortcutKey]: nextShortcut }
    await applyExternalConfig(config)

    expect(harness.state.toolResultRetentionDays.value).toBe('30')
    expect(harness.state.databasePageSize.value).toBe('200')
    expect(harness.state.developerChName.value).toBe('Team')
    expect(harness.state.proxyUrl.value).toBe('http://127.0.0.1:7890')
    expect(harness.state.shortcuts.value[shortcutKey]).toBe(nextShortcut)
    expect(harness.state.toolPolicy.value).toBe(originalToolPolicy)
    expect(harness.state.aiToolAllowlist.value).toEqual(originalToolAllowlist)
    expect(harness.state.aiMcpToolGrants.value).toEqual(originalMcpGrants)
    expect(harness.state.aiToolGrants.value).toEqual(originalToolGrants)
  })

  it('merges sibling notification and shortcut keys without discarding each other', async () => {
    const harness = mountSettings({ tab: 'general' })
    await flushPromises()
    const notificationA = NOTIFICATION_KEYS[0]
    const notificationB = NOTIFICATION_KEYS[1]
    const shortcutA = ALL_SHORTCUT_KEYS[0]
    const shortcutB = ALL_SHORTCUT_KEYS[1]
    const baselineNotifications = { ...harness.state.notifications.value }
    const baselineShortcuts = { ...harness.state.shortcuts.value }
    const config = createConfigFromState(harness.state)
    const localNotification = baselineNotifications[notificationA] === 'off' ? 'system' : 'off'
    const externalNotification = baselineNotifications[notificationB] === 'off' ? 'system' : 'off'
    const localShortcut = baselineShortcuts[shortcutA] === 'CmdOrCtrl+Alt+7' ? 'CmdOrCtrl+Alt+6' : 'CmdOrCtrl+Alt+7'
    const externalShortcut = baselineShortcuts[shortcutB] === 'CmdOrCtrl+Alt+8' ? 'CmdOrCtrl+Alt+9' : 'CmdOrCtrl+Alt+8'

    harness.state.notifications.value = {
      ...harness.state.notifications.value,
      [notificationA]: localNotification
    }
    harness.state.shortcuts.value = {
      ...harness.state.shortcuts.value,
      [shortcutA]: localShortcut
    }
    config.notifications[notificationB] = externalNotification
    config.app.shortcuts[shortcutB] = externalShortcut

    await applyExternalConfig(config)

    expect(harness.state.notifications.value[notificationA]).toBe(localNotification)
    expect(harness.state.notifications.value[notificationB]).toBe(externalNotification)
    expect(harness.state.shortcuts.value[shortcutA]).toBe(localShortcut)
    expect(harness.state.shortcuts.value[shortcutB]).toBe(externalShortcut)
  })

  it('merges sibling audit rules and database editor fields without discarding each other', async () => {
    const harness = mountSettings({ tab: 'database-client' })
    await flushPromises()
    const ruleA = SQL_AUDIT_RULES[0].id
    const ruleB = SQL_AUDIT_RULES[1].id
    const editorA: string = DATABASE_EDITOR_BOOLEAN_KEYS[0]
    const editorB: string = DATABASE_EDITOR_BOOLEAN_KEYS[1]
    const baselineRules = { ...harness.state.databaseAuditRules.value }
    const baselineEditor = { ...harness.state.databaseEditor.value }
    const config = createConfigFromState(harness.state)
    const localRule = !baselineRules[ruleA]
    const externalRule = !baselineRules[ruleB]
    const localEditor = !baselineEditor[editorA]
    const externalEditor = !baselineEditor[editorB]

    harness.state.databaseAuditRules.value = {
      ...harness.state.databaseAuditRules.value,
      [ruleA]: localRule
    }
    harness.state.databaseEditor.value = {
      ...harness.state.databaseEditor.value,
      [editorA]: localEditor
    }
    config.database.audit.rules[ruleB] = externalRule
    config.database.editor[editorB] = externalEditor

    await applyExternalConfig(config)

    expect(harness.state.databaseAuditRules.value[ruleA]).toBe(localRule)
    expect(harness.state.databaseAuditRules.value[ruleB]).toBe(externalRule)
    expect(harness.state.databaseEditor.value[editorA]).toBe(localEditor)
    expect(harness.state.databaseEditor.value[editorB]).toBe(externalEditor)
  })

  it('merges disjoint auto-save array elements and keeps local order', async () => {
    const harness = mountSettings({ tab: 'general' })
    await flushPromises()
    const config = createConfigFromState(harness.state)
    harness.state.aiToolAllowlist.value = ['local-tool']
    harness.state.scriptTypes.value = [{ name: 'local_type', description: 'local', error: false }]
    config.ai.agent.tool_allowlist = ['external-tool']
    config.sql_generator.script_types = [{ name: 'external_type', description: 'external' }]

    await applyExternalConfig(config)

    expect(harness.state.aiToolAllowlist.value).toEqual(['local-tool', 'external-tool'])
    expect(harness.state.scriptTypes.value).toEqual([
      { name: 'local_type', description: 'local', error: false },
      { name: 'external_type', description: 'external', error: false }
    ])
  })

  it('waits for an in-flight external merge before building the auto-save payload', async () => {
    const harness = mountSettings({ tab: 'general' })
    await flushPromises()
    const config = createConfigFromState(harness.state)
    config.update.check_interval = config.update.check_interval === 6 ? 24 : 6
    const nextAutoUpdate = !harness.state.autoUpdate.value
    harness.state.autoUpdate.value = nextAutoUpdate
    await nextTick()

    const externalConfig = deferred<any>()
    vi.mocked(ipc.getConfig).mockReturnValueOnce(externalConfig.promise)
    vi.mocked(ipc.patchConfig).mockClear()
    expect(configChangedHandler).not.toBeNull()
    const pendingConfig = configChangedHandler?.()
    await flushPromises()

    harness.state.selectTab('api')
    await flushPromises()
    expect(ipc.patchConfig).not.toHaveBeenCalled()

    externalConfig.resolve(config)
    await pendingConfig
    await flushPromises()

    expect(ipc.patchConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          auto_update: nextAutoUpdate,
          check_interval: config.update.check_interval
        })
      }),
      expect.anything()
    )
  })

  it('removes its config listener on unmount', async () => {
    const harness = mountSettings({ tab: 'general' })
    await flushPromises()
    expect(configChangedHandler).not.toBeNull()

    const index = mountedWrappers.findIndex((entry) => entry.wrapper === harness.wrapper)
    if (index >= 0) mountedWrappers.splice(index, 1)
    harness.wrapper.unmount()

    expect(removeConfigWatcher).toHaveBeenCalledTimes(1)
  })
})
