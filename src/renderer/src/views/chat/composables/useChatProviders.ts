import { computed, ref, watch } from 'vue'
import { t } from '@/i18n'
import { getAiProviders } from '@/api'
import {
  normalizeAiCompressKeepRecent,
  normalizeAiCompressThreshold,
  normalizeToolPolicy,
  TOOL_POLICY_OPTIONS
} from '@shared/aiBehavior'
import { modelSupportsImage as modelInfoSupportsImage } from '@shared/aiAttachments'

const THINKING_PREFS_KEY = 'chat_thinking_prefs'

// 服务商/模型选择、推理等级、工具审批模式，以及 AI 配置派生的压缩与用量展示开关
export function useChatProviders({ config, getCurrentSession }) {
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

  async function loadProviders() {
    const catalog = await getAiProviders()
    providers.value = catalog || []
    if (providers.value.length === 0) {
      models.value = []
      selectedModel.value = ''
      return
    }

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

  watch(
    () => config.value?.ai.agent.tool_policy,
    (value) => {
      if (value !== undefined) approvalMode.value = normalizeToolPolicy(value)
    },
    { immediate: true }
  )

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
    loadThinkingPrefs,
    applyProviderModels,
    loadProviders,
    toggleModelMenu,
    closeModelMenu,
    chooseModelValue,
    chooseModel,
    chooseReasoningLevel
  }
}
