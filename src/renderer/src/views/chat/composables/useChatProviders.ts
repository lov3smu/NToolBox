import { computed, ref, watch } from 'vue'
import { t } from '@/i18n'
import { getAiProviders, patchConfig } from '@/ipc'
import {
  normalizeAiCompressKeepRecent,
  normalizeAiCompressThreshold,
  normalizeToolPolicy,
  TOOL_POLICY_OPTIONS
} from '@shared/aiBehavior'
import { modelSupportsImage as modelInfoSupportsImage } from '@shared/aiAttachments'
import { LOCAL_PROVIDER_TYPES } from '@shared/aiCost'

const THINKING_PREFS_KEY = 'chat_thinking_prefs'

// 服务商/模型选择、推理等级、工具审批模式，以及 AI 配置派生的压缩与用量展示开关
export function useChatProviders({ config, getCurrentSession, persistCurrentSession, showError, showSuccess }) {
  const providers = ref<any[]>([])
  const selectedProvider = ref('')
  const selectedModel = ref('')
  const models = ref<any[]>([])
  const modelMenuOpen = ref(false)
  const approvalMode = ref('all')
  const approvalModeOptions = computed(() => [
    ...TOOL_POLICY_OPTIONS,
    { value: 'chat', label: '仅对话', hint: '不调用任何工具，仅进行对话', icon: 'message-square', tone: 'muted' }
  ])
  const thinkingMode = ref('auto')
  const reasoningLevels = [
    {
      value: 'auto',
      get label() {
        return t('自动')
      },
      get hint() {
        return t('由模型决定')
      }
    },
    {
      value: 'on',
      get label() {
        return t('高')
      },
      get hint() {
        return t('深度思考')
      }
    },
    {
      value: 'off',
      get label() {
        return t('低')
      },
      get hint() {
        return t('快速响应')
      }
    }
  ]
  const thinkingPrefs = ref(loadThinkingPrefs())

  const showUsage = computed(() => config.value?.ai?.usage?.show !== false)
  const compressThreshold = computed(
    () => normalizeAiCompressThreshold(config.value?.ai.context.compress_threshold) / 100
  )
  const compressKeepRecent = computed(() => normalizeAiCompressKeepRecent(config.value?.ai.context.keep_recent))

  const currentProvider = computed(() => providers.value.find((p) => p.type === selectedProvider.value))
  const hasCurrentApiKey = computed(() => Boolean(currentProvider.value?.hasApiKey))
  const showKeyWarning = computed(() => providers.value.length > 0 && !hasCurrentApiKey.value)
  const selectableProviders = computed(() =>
    providers.value.filter((provider) => provider.hasApiKey && (provider.models || []).length > 0)
  )
  const selectedModelInfo = computed(() => models.value.find((model) => model.id === selectedModel.value))
  const chatModelOptions = computed(() =>
    selectableProviders.value.flatMap((provider) =>
      (provider.models || []).map((model) => ({
        value: `${provider.type}:${model.id}`,
        label: `${provider.custom ? provider.name : t(provider.name)} · ${model.name || model.id}`
      }))
    )
  )
  const selectedModelValue = computed(() =>
    selectedProvider.value && selectedModel.value ? `${selectedProvider.value}:${selectedModel.value}` : ''
  )
  const selectedModelLabel = computed(() => {
    if (!selectedModel.value) return ''
    const provider = providers.value.find((item) => item.type === selectedProvider.value)
    const providerName = provider ? (provider.custom ? provider.name : t(provider.name)) : ''
    const modelName = selectedModelInfo.value?.name || selectedModel.value
    return providerName ? `${providerName} · ${modelName}` : modelName
  })
  const reasoningLevelLabel = computed(() =>
    t(reasoningLevels.find((level) => level.value === thinkingMode.value)?.label || t('自动'))
  )
  const modelSupportsImage = computed(() => modelInfoSupportsImage(selectedModelInfo.value))
  const modelSupportsThinking = computed(() => Boolean(selectedModelInfo.value?.thinking))
  const localPureMode = computed(() => config.value?.ai?.local?.pure_mode === true)
  const isLocalModel = computed(() => LOCAL_PROVIDER_TYPES.has(selectedProvider.value))
  const localModeBusy = ref(false)
  const localProviderCandidates = computed(() =>
    providers.value.filter((provider) => LOCAL_PROVIDER_TYPES.has(provider.type) && (provider.models || []).length > 0)
  )
  const localModeBadge = computed(() => {
    if (localPureMode.value) {
      return {
        label: t('纯本地模式'),
        hint: t('模型、上下文压缩与工具调用均在本机完成，联网与外部工具已禁用')
      }
    }
    if (isLocalModel.value) {
      return {
        label: t('本地模型服务'),
        hint: t('当前使用本地模型服务商，工具调用经本地适配层处理')
      }
    }
    return {
      label: t('开启纯本地'),
      hint: t('一键开启纯本地模式，使用本机 Ollama / LM Studio')
    }
  })
  const localModeActionTitle = computed(() => {
    if (localPureMode.value) return t('点击关闭纯本地模式')
    if (isLocalModel.value) return t('点击开启纯本地模式')
    return t('一键开启纯本地模式，使用本机 Ollama / LM Studio')
  })
  const localModeHint = computed(() => {
    if (!localPureMode.value) return { active: false, tone: 'local', text: '', actionLabel: '' }
    if (!isLocalModel.value) {
      return {
        active: true,
        tone: 'warning',
        text: t('纯本地模式已开启，但当前服务商不是本地模型；对话会被拦截，请切换到 Ollama 或 LM Studio'),
        actionLabel: t('切换本地模型')
      }
    }
    return {
      active: true,
      tone: 'local',
      text: t('纯本地模式已启用：模型、压缩与允许的工具均在本机运行，联网、远程数据库、HTTP 与 MCP 工具已禁用'),
      actionLabel: ''
    }
  })

  function loadThinkingPrefs() {
    try {
      return JSON.parse(localStorage.getItem(THINKING_PREFS_KEY)) || {}
    } catch {
      return {}
    }
  }

  function applyProviderModels(type, preferredModel = '') {
    const provider = providers.value.find((p) => p.type === type)
    if (!provider) {
      models.value = []
      selectedModel.value = ''
      return
    }

    models.value = provider.models || []
    const hasPreferred = models.value.some((model) => model.id === preferredModel)
    selectedModel.value = hasPreferred ? preferredModel : provider.defaultModel || models.value[0]?.id || ''
  }

  let loadSequence = 0

  async function loadProviders() {
    const sequence = ++loadSequence
    let catalog: any[]
    try {
      catalog = (await getAiProviders()) || []
    } catch {
      return
    }
    // 并发刷新只采用最后一次结果；空目录/失败时保留上一次可用目录，避免模型选择器闪烁消失
    if (sequence !== loadSequence) return
    if (!Array.isArray(catalog) || catalog.length === 0) {
      if (providers.value.length > 0) return
      providers.value = []
      models.value = []
      selectedModel.value = ''
      return
    }
    providers.value = catalog

    const usable = providers.value.filter((p) => p.hasApiKey && (p.models || []).length > 0)
    const defaultType = config.value?.ai.provider || ''
    const requestedType = selectedProvider.value || getCurrentSession()?.provider || ''
    const pool = usable.length > 0 ? usable : providers.value
    const provider = pool.find((p) => p.type === requestedType) || pool.find((p) => p.type === defaultType) || pool[0]
    selectedProvider.value = provider.type

    let preferredModel = ''
    if (requestedType === provider.type) {
      preferredModel = selectedModel.value
    } else if (getCurrentSession()?.model) {
      preferredModel = getCurrentSession().model
    }
    applyProviderModels(provider.type, preferredModel)
  }

  function reportPreferenceSaveError(error?: any) {
    if (typeof showError !== 'function') return
    const detail = typeof error === 'string' ? error : error?.message
    showError(detail ? t('保存失败: {error}', { error: detail }) : t('保存失败，请检查配置'))
  }

  async function persistModelSelection(type, modelId) {
    try {
      const saved = await patchConfig({
        ai: {
          provider: type,
          models: { [type]: { default: modelId } }
        }
      })
      if (saved === false) reportPreferenceSaveError()
    } catch (error) {
      reportPreferenceSaveError(error)
    }
  }

  function resolveLocalProviderModel(provider) {
    const models = Array.isArray(provider?.models) ? provider.models : []
    const preferred = String(provider?.defaultModel || '').trim()
    if (preferred && models.some((model) => model?.id === preferred)) return preferred
    return models[0]?.id || ''
  }

  function pickLocalProvider() {
    const candidates = localProviderCandidates.value
    if (!candidates.length) return null
    return (
      candidates.find((provider) => provider.type === selectedProvider.value) ||
      candidates.find((provider) => provider.type === config.value?.ai?.provider) ||
      candidates[0]
    )
  }

  async function enablePureLocalMode() {
    const provider = pickLocalProvider()
    if (!provider) {
      if (typeof showError === 'function') {
        showError(t('未检测到可用的本地模型，请先启动并配置 Ollama 或 LM Studio'))
      }
      return
    }
    const modelId = resolveLocalProviderModel(provider)
    if (!modelId) {
      if (typeof showError === 'function') showError(t('本地模型服务商未配置模型'))
      return
    }
    if (localModeBusy.value) return
    localModeBusy.value = true
    const prevProvider = selectedProvider.value
    const prevModel = selectedModel.value
    const prevProviderInfo = providers.value.find((item) => item.type === prevProvider)
    selectedProvider.value = provider.type
    applyProviderModels(provider.type, modelId)
    const rollback = () => {
      selectedProvider.value = prevProvider
      if (prevProviderInfo) applyProviderModels(prevProvider, prevModel)
      else selectedModel.value = prevModel
      localModeBusy.value = false
    }
    let saved: boolean
    try {
      saved = await patchConfig({
        ai: {
          provider: provider.type,
          local: { pure_mode: true },
          models: { [provider.type]: { default: modelId } }
        }
      })
    } catch (error) {
      rollback()
      reportPreferenceSaveError(error)
      return
    }
    if (saved === false) {
      rollback()
      reportPreferenceSaveError()
      return
    }
    const session = getCurrentSession()
    if (session && (session.provider !== provider.type || session.model !== modelId)) {
      session.provider = provider.type
      session.model = modelId
      session.updatedAt = Date.now()
      persistCurrentSession?.(session)
    }
    localModeBusy.value = false
    if (typeof showSuccess === 'function') showSuccess(t('已开启纯本地模式'))
  }

  async function activateLocalModel() {
    await enablePureLocalMode()
  }

  async function toggleLocalPureMode() {
    if (localModeBusy.value) return
    if (!localPureMode.value) {
      await enablePureLocalMode()
      return
    }
    localModeBusy.value = true
    try {
      const saved = await patchConfig({ ai: { local: { pure_mode: false } } })
      if (saved === false) reportPreferenceSaveError()
      else if (typeof showSuccess === 'function') showSuccess(t('已关闭纯本地模式'))
    } catch (error) {
      reportPreferenceSaveError(error)
    } finally {
      localModeBusy.value = false
    }
  }

  async function persistApprovalMode(agentPatch) {
    try {
      const saved = await patchConfig({ ai: { agent: agentPatch } })
      if (saved === false) reportPreferenceSaveError()
    } catch (error) {
      reportPreferenceSaveError(error)
    }
  }

  function toggleModelMenu() {
    if (!modelSupportsThinking.value) return
    modelMenuOpen.value = !modelMenuOpen.value
  }

  function closeModelMenu() {
    modelMenuOpen.value = false
  }

  function chooseModelValue(value) {
    const [type, ...rest] = String(value || '').split(':')
    const modelId = rest.join(':').trim()
    if (!type || !modelId) return
    const provider = selectableProviders.value.find((item) => item.type === type)
    if (!provider || !(provider.models || []).some((model) => model.id === modelId)) return
    chooseModel(type, modelId)
  }

  function chooseModel(type, modelId) {
    if (!type || !modelId) return
    if (type !== selectedProvider.value) {
      selectedProvider.value = type
      applyProviderModels(type, modelId)
    } else if (models.value.some((model) => model.id === modelId)) {
      selectedModel.value = modelId
    }
    closeModelMenu()
    if (selectedProvider.value !== type || selectedModel.value !== modelId) return
    const session = getCurrentSession()
    if (session && (session.provider !== type || session.model !== modelId)) {
      session.provider = type
      session.model = modelId
      session.updatedAt = Date.now()
      persistCurrentSession?.(session)
    }
    void persistModelSelection(type, modelId)
  }

  function chooseReasoningLevel(value) {
    thinkingMode.value = value
    closeModelMenu()
  }

  watch(
    () => [config.value?.ai.provider, config.value?.ai.keys, config.value?.ai.models],
    () => loadProviders(),
    { deep: true }
  )

  watch(selectedModel, (model) => {
    thinkingMode.value = thinkingPrefs.value[model] || 'auto'
  })

  watch(thinkingMode, (mode) => {
    if (!selectedModel.value) return
    thinkingPrefs.value = { ...thinkingPrefs.value, [selectedModel.value]: mode }
    try {
      localStorage.setItem(THINKING_PREFS_KEY, JSON.stringify(thinkingPrefs.value))
    } catch {
      // 本地存储不可用时仅保留当前会话内的选择
    }
  })

  let lastApprovalChatOnly = config.value?.ai?.agent?.chat_only === true
  watch(
    [() => config.value?.ai?.agent?.tool_policy, () => config.value?.ai?.agent?.chat_only],
    ([value, chatOnly]) => {
      lastApprovalChatOnly = chatOnly === true
      if (value !== undefined) approvalMode.value = chatOnly === true ? 'chat' : normalizeToolPolicy(value)
    },
    { immediate: true }
  )

  watch(approvalMode, (mode) => {
    const nextChatOnly = mode === 'chat'
    const currentPolicy = normalizeToolPolicy(config.value?.ai?.agent?.tool_policy)
    const nextPolicy = nextChatOnly ? currentPolicy : normalizeToolPolicy(mode)
    const agentPatch: Record<string, any> = {}
    if (nextChatOnly !== lastApprovalChatOnly) agentPatch.chat_only = nextChatOnly
    if (!nextChatOnly && nextPolicy !== currentPolicy) agentPatch.tool_policy = nextPolicy
    if (Object.keys(agentPatch).length === 0) return
    lastApprovalChatOnly = nextChatOnly
    void persistApprovalMode(agentPatch)
  })

  return {
    providers,
    selectedProvider,
    selectedModel,
    models,
    modelMenuOpen,
    approvalMode,
    approvalModeOptions,
    thinkingMode,
    reasoningLevels,
    thinkingPrefs,
    showUsage,
    compressThreshold,
    compressKeepRecent,
    currentProvider,
    hasCurrentApiKey,
    showKeyWarning,
    selectableProviders,
    selectedModelInfo,
    chatModelOptions,
    selectedModelValue,
    selectedModelLabel,
    reasoningLevelLabel,
    modelSupportsImage,
    modelSupportsThinking,
    localPureMode,
    isLocalModel,
    localModeBusy,
    localProviderCandidates,
    localModeBadge,
    localModeActionTitle,
    localModeHint,
    loadThinkingPrefs,
    applyProviderModels,
    loadProviders,
    toggleModelMenu,
    closeModelMenu,
    chooseModelValue,
    chooseModel,
    chooseReasoningLevel,
    toggleLocalPureMode,
    activateLocalModel
  }
}
