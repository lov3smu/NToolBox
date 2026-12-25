import { computed, ref } from 'vue'
import {
  aiSystemPrompt,
  aiTestModel,
  configLastError,
  getAiApiKey,
  getAiProviders,
  getLastIpcError,
  openExternal,
  patchConfig,
  reloadConfig,
  validateApiKey
} from '@/ipc'
import { createCustomProviderId, CUSTOM_PROVIDER_LIMIT } from '@shared/customProviders'
import { parseScenarioModel } from '@shared/aiBehavior'
import { SECRET_MASK, isSecretMask } from '@shared/secrets'
import { t } from '@/i18n'
import { createProviderModelFetch } from './providerModelFetch'

async function resolveConfigFailureDetail() {
  const detail = await configLastError()
  return (typeof detail === 'string' && detail.trim()) || getLastIpcError()
}

export function createProviderState({ showError, showSuccess, modelPersistence }) {
  const aiProvider = ref('bailian')
  const aiApiKeys = ref({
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
  })
  const aiProviders = ref<any[]>([])
  const aiBaseUrls = ref<Record<string, any>>({})
  const savedApiKeys = ref<Record<string, any>>({})
  const savedBaseUrls = ref<Record<string, any>>({})
  const savedCustomProviders = ref<Array<{ id: string; name: string }>>([])
  const aiModels = ref<Record<string, any>>({})
  const fallbackEnabled = ref(true)
  const fallbackModels = ref<any[]>([])
  const modelConfigs = ref<Record<string, any>>({})
  const initialModelConfigs = ref<Record<string, any>>({})
  const modelConfigSources = ref<Record<string, any>>({})
  const modelFetching = ref<Record<string, any>>({})
  const modelFetchMessage = ref<Record<string, any>>({})
  const modelFetchSuccess = ref<Record<string, any>>({})
  const providerSaving = ref<Record<string, any>>({})
  const expandedProviders = ref<Record<string, any>>({})
  const pendingProviders = ref<Record<string, any>>({})
  const addProviderOpen = ref(false)
  const removeProviderTarget = ref('')
  const openCustomSettings = ref<Record<string, any>>({})
  const expandedModels = ref<Record<string, any>>({})
  const modelDrag = ref({ type: '', enabled: false, from: -1, over: -1 })

  const scenarioModelOptions = computed(() =>
    aiProviders.value.flatMap((provider) =>
      (modelConfigs.value[provider.type]?.models || []).map((model) => ({
        value: `${provider.type}:${model.id}`,
        label: `${t(provider.name)} · ${model.name || model.id}`
      }))
    )
  )

  const showApiKey = ref<Record<string, any>>({})
  const revealedApiKeys = ref<Record<string, any>>({})
  const testingApiKey = ref<Record<string, any>>({})
  const apiKeyTestResult = ref<Record<string, any>>({})
  const testingModel = ref<Record<string, any>>({})
  const modelTestResults = ref<Record<string, any>>({})
  const systemPromptDialog = ref({ visible: false, loading: false, prompt: '', error: '' })

  const visibleProviders = computed(() =>
    aiProviders.value.filter((provider) => hasProviderKey(provider.type) || pendingProviders.value[provider.type])
  )
  const addableProviders = computed(() =>
    aiProviders.value.filter((provider) => !hasProviderKey(provider.type) && !pendingProviders.value[provider.type])
  )
  const canAddCustomProvider = computed(() => {
    const custom = aiProviders.value.filter((provider) => provider.custom)
    if (custom.some((provider) => pendingProviders.value[provider.type])) return false
    return custom.length < CUSTOM_PROVIDER_LIMIT
  })
  const chatModelOptions = computed(() =>
    visibleProviders.value.flatMap((provider) =>
      (modelConfigs.value[provider.type]?.models || [])
        .filter((model) => model.id)
        .map((model) => ({
          value: `${provider.type}:${model.id}`,
          label: `${t(provider.name)} · ${model.name || model.id}`
        }))
    )
  )
  const fallbackModelOptions = computed(() => {
    const options = [...chatModelOptions.value]
    const seen = new Set(options.map((option) => option.value))
    for (const entry of fallbackModels.value) {
      const value = String(entry || '').trim()
      if (!value || seen.has(value)) continue
      seen.add(value)
      options.push({ value, label: value })
    }
    return options
  })
  const aiProviderModel = computed({
    get() {
      const config = modelConfigs.value[aiProvider.value]
      if (!config) return ''
      const model = config.default || config.models?.[0]?.id || ''
      return model ? `${aiProvider.value}:${model}` : ''
    },
    set(value) {
      const parsed = parseScenarioModel(value)
      if (!parsed) return
      const config = modelConfigs.value[parsed.provider]
      if (!config || !config.models.some((model) => model.id === parsed.model)) return
      aiProvider.value = parsed.provider
      config.default = parsed.model
    }
  })
  const removeProviderMessage = computed(() => {
    const type = removeProviderTarget.value
    if (!type) return ''
    const provider = aiProviders.value.find((item) => item.type === type)
    const name = providerName(type)
    if (pendingProviders.value[type] && !hasProviderKey(type)) {
      return t('「{name}」尚未保存，移除后不会写入配置。', { name })
    }
    if (provider?.hasEnvKey && !(savedApiKeys.value[type] || '').trim()) {
      return t('「{name}」的密钥来自环境变量 {envKey}，无法移除；确认后将丢弃未保存的修改，服务商仍会显示在列表中。', {
        name,
        envKey: provider.envKey
      })
    }
    if (provider?.hasEnvKey) {
      return t(
        '将删除「{name}」已保存的 API 密钥、自定义地址与模型目录，并移除引用它的备用模型；检测到环境变量 {envKey}，之后仍会使用环境变量中的密钥。',
        { name, envKey: provider.envKey }
      )
    }
    return t('将立即删除「{name}」的 API 密钥、自定义地址与模型目录，并移除引用它的备用模型。', { name })
  })

  function cloneModelMap() {
    return JSON.parse(JSON.stringify(aiModels.value || {}))
  }

  function normalizeModelList(models) {
    return (Array.isArray(models) ? models : [])
      .map((model) => {
        const id = String(model?.id || '').trim()
        if (!id) return null
        const name = String(model?.name || id).trim() || id
        const normalized: any = { id, name }
        const contextWindow = Number(model?.contextWindow)
        if (Number.isFinite(contextWindow) && contextWindow > 0) {
          normalized.contextWindow = Math.floor(contextWindow)
        }
        const maxOutput = Number(model?.maxOutput)
        if (Number.isFinite(maxOutput) && maxOutput > 0) {
          normalized.maxOutput = Math.floor(maxOutput)
        }
        const inputTypes = Array.isArray(model?.inputTypes) ? [...new Set(model.inputTypes)] : ['text']
        normalized.inputTypes = inputTypes.filter((item) => item === 'text' || item === 'image')
        if (normalized.inputTypes.length === 0) normalized.inputTypes = ['text']
        for (const key of ['inputPrice', 'outputPrice']) {
          const value = model?.[key]
          if (value === null || value === undefined || value === '') continue
          const price = Number(value)
          if (Number.isFinite(price) && price >= 0) normalized[key] = Math.round(price * 10000) / 10000
        }
        return normalized
      })
      .filter(Boolean)
  }

  function isSameModelConfig(a, b) {
    if (!a || !b) return false
    return (
      JSON.stringify({ default: a.default || '', models: normalizeModelList(a.models) }) ===
      JSON.stringify({ default: b.default || '', models: normalizeModelList(b.models) })
    )
  }

  function cloneModelConfig(config) {
    return {
      default: config.default,
      models: config.models.map((model) => ({
        ...model,
        inputTypes: [...(model.inputTypes || [])]
      }))
    }
  }

  function createProviderModelConfig(provider) {
    const saved = aiModels.value[provider.type]
    if (saved && Array.isArray(saved.models) && saved.models.length > 0) {
      const config = {
        default: saved.default || saved.models[0].id,
        models: normalizeModelList(saved.models)
      }
      return { config, initial: cloneModelConfig(config), source: 'config' }
    }

    const models = normalizeModelList(provider.models)
    const config = {
      default: models.some((model) => model.id === provider.defaultModel) ? provider.defaultModel : models[0]?.id || '',
      models
    }
    return { config, initial: cloneModelConfig(config), source: 'builtin' }
  }

  function initModelConfigs(providers) {
    const configs: any = {}
    const initial: any = {}
    const sources: any = {}
    for (const provider of providers) {
      const { config, initial: saved, source } = createProviderModelConfig(provider)
      configs[provider.type] = config
      initial[provider.type] = saved
      sources[provider.type] = source
    }
    modelConfigs.value = configs
    initialModelConfigs.value = initial
    modelConfigSources.value = sources
  }

  function serializeProviderModels(type) {
    const config = modelConfigs.value[type]
    if (!config || config.models.length === 0) return null
    const source = modelConfigSources.value[type]
    const changed = !isSameModelConfig(config, initialModelConfigs.value[type])
    if (source === 'builtin' && !changed) return null
    return {
      default: config.default || config.models[0]?.id || '',
      models: normalizeModelList(config.models)
    }
  }

  function hasStoredApiKey(type) {
    return Boolean((aiApiKeys.value[type] || '').trim())
  }

  function isValidBaseUrl(value) {
    const trimmed = String(value || '').trim()
    if (!trimmed) return true
    try {
      const url = new URL(trimmed)
      return url.protocol === 'https:' || url.protocol === 'http:'
    } catch {
      return false
    }
  }

  function providerName(type) {
    const found = aiProviders.value.find((provider) => provider.type === type)?.name
    return found ? t(found) : type
  }

  function hasProviderKey(type) {
    const provider = aiProviders.value.find((item) => item.type === type)
    if (provider?.requiresApiKey === false) return Boolean(provider.hasApiKey)
    if ((savedApiKeys.value[type] || '').trim()) return true
    return Boolean(provider?.hasApiKey || provider?.hasEnvKey)
  }

  function addProvider(provider) {
    pendingProviders.value = { ...pendingProviders.value, [provider.type]: true }
    expandedProviders.value = { ...expandedProviders.value, [provider.type]: true }
    if (!aiProvider.value || !hasProviderKey(aiProvider.value)) aiProvider.value = provider.type
    addProviderOpen.value = false
  }

  function addCustomProvider() {
    const pending = aiProviders.value.find((provider) => provider.custom && pendingProviders.value[provider.type])
    if (pending) {
      expandedProviders.value = { ...expandedProviders.value, [pending.type]: true }
      addProviderOpen.value = false
      return pending.type
    }
    if (aiProviders.value.filter((provider) => provider.custom).length >= CUSTOM_PROVIDER_LIMIT) return ''
    const type = createCustomProviderId(aiProviders.value.map((provider) => provider.type))
    const provider = {
      type,
      name: t('自定义服务商'),
      description: t('自定义 OpenAI 兼容服务商'),
      requiresGroupId: false,
      requiresEndpointId: false,
      requiresApiKey: true,
      docsUrl: '',
      envKey: '',
      hasEnvKey: false,
      baseUrl: '',
      defaultBaseUrl: '',
      custom: true,
      models: [],
      defaultModel: '',
      hasApiKey: false
    }
    aiProviders.value = [...aiProviders.value, provider]
    aiApiKeys.value = { ...aiApiKeys.value, [type]: '' }
    aiBaseUrls.value = { ...aiBaseUrls.value, [type]: '' }
    modelConfigs.value = { ...modelConfigs.value, [type]: { default: '', models: [] } }
    initialModelConfigs.value = { ...initialModelConfigs.value, [type]: { default: '', models: [] } }
    modelConfigSources.value = { ...modelConfigSources.value, [type]: 'builtin' }
    pendingProviders.value = { ...pendingProviders.value, [type]: true }
    expandedProviders.value = { ...expandedProviders.value, [type]: true }
    if (!aiProvider.value || !hasProviderKey(aiProvider.value)) aiProvider.value = type
    addProviderOpen.value = false
    return type
  }

  function requestRemoveProvider(provider) {
    removeProviderTarget.value = provider.type
  }

  function clearProviderState(type) {
    // 只丢弃待添加与展开状态；模型配置保留，避免服务商以环境变量密钥重新出现时卡片因缺少配置而报错
    const nextPending = { ...pendingProviders.value }
    delete nextPending[type]
    pendingProviders.value = nextPending
    const nextExpanded = { ...expandedProviders.value }
    delete nextExpanded[type]
    expandedProviders.value = nextExpanded
  }

  async function confirmRemoveProvider() {
    const type = removeProviderTarget.value
    removeProviderTarget.value = ''
    if (!type) return
    const provider = aiProviders.value.find((item) => item.type === type)
    if (!provider) return

    const hasStoredKey = Boolean((savedApiKeys.value[type] || '').trim())
    if (!hasStoredKey && provider.requiresApiKey !== false) {
      // 未保存的草稿或仅靠环境变量提供密钥：不删除持久化配置，仅还原卡片状态
      cancelProviderCard(provider)
      return
    }

    // patchConfig 对对象做深合并，delete 不会清除已存字段，必须用空值覆盖再由归一化丢弃
    const baselineKeys = { ...savedApiKeys.value }
    const baselineBaseUrls = { ...savedBaseUrls.value }
    const baselineModels = cloneModelMap()
    const baselineFallbackModels = [...fallbackModels.value]
    const baselineCustomProviders = savedCustomProviders.value.map((item) => ({ ...item }))
    const nextApiKeys = { ...baselineKeys, [type]: '' }
    const nextBaseUrls = { ...baselineBaseUrls, [type]: '' }
    const nextModels = { ...baselineModels, [type]: { default: '', models: [] } }
    const nextFallbackModels = baselineFallbackModels
      .map((entry) => String(entry || '').trim())
      .filter((entry) => entry && parseScenarioModel(entry)?.provider !== type)
    const nextCustomProviders = provider.custom
      ? aiProviders.value
          .filter((item) => item.custom && item.type !== type)
          .map((item) => ({ id: item.type, name: String(item.name || '').trim() || t('自定义服务商') }))
      : null
    let nextAiProvider = aiProvider.value

    providerSaving.value = { ...providerSaving.value, [type]: true }
    try {
      const success = await modelPersistence.run(async () => {
        const savedModelState = modelPersistence.getSavedModelState()
        const baselineProvider = savedModelState?.ai?.provider ?? aiProvider.value
        let targetProvider = aiProvider.value
        if (targetProvider === type) {
          targetProvider =
            aiProviders.value.find(
              (item) => item.type !== type && (nextApiKeys[item.type] || item.hasApiKey || item.hasEnvKey)
            )?.type || ''
        }
        nextAiProvider = targetProvider
        const base = {
          ai: {
            provider: baselineProvider,
            keys: baselineKeys,
            base_urls: baselineBaseUrls,
            models: baselineModels,
            fallback: { models: baselineFallbackModels }
          }
        }
        if (nextCustomProviders) (base.ai as any).custom_providers = baselineCustomProviders
        const patch = {
          ai: {
            provider: nextAiProvider,
            keys: nextApiKeys,
            base_urls: nextBaseUrls,
            models: nextModels,
            fallback: { models: nextFallbackModels }
          }
        }
        if (nextCustomProviders) (patch.ai as any).custom_providers = nextCustomProviders
        return patchConfig(patch, base)
      })
      if (!success) {
        const detail = await resolveConfigFailureDetail()
        showError(detail ? t('移除失败: {error}', { error: detail }) : t('移除失败，请检查配置'))
        return
      }

      const nextDraftKeys = { ...aiApiKeys.value }
      delete nextDraftKeys[type]
      aiApiKeys.value = nextDraftKeys
      resetApiKeyVisibility(type)
      const nextDraftBaseUrls = { ...aiBaseUrls.value }
      delete nextDraftBaseUrls[type]
      aiBaseUrls.value = nextDraftBaseUrls
      savedApiKeys.value = nextApiKeys
      savedBaseUrls.value = nextBaseUrls
      aiModels.value = nextModels
      aiProvider.value = nextAiProvider
      fallbackModels.value = nextFallbackModels
      clearProviderState(type)
      await reloadConfig()

      const providers = await getAiProviders()
      if (Array.isArray(providers) && providers.length > 0) {
        aiProviders.value = providers
        savedCustomProviders.value = providers
          .filter((item) => item.custom)
          .map((item) => ({ id: item.type, name: String(item.name || '') }))
      } else if (nextCustomProviders) {
        savedCustomProviders.value = nextCustomProviders.map((item) => ({ ...item }))
      }
      showSuccess(t('{name} 已移除', { name: t(provider.name) }))
    } catch (e) {
      showError(t('移除失败: {error}', { error: e.message }))
    } finally {
      providerSaving.value = { ...providerSaving.value, [type]: false }
    }
  }

  function isProviderExpanded(type) {
    return Boolean(expandedProviders.value[type])
  }

  function toggleProviderExpanded(type) {
    expandedProviders.value = { ...expandedProviders.value, [type]: !expandedProviders.value[type] }
  }

  function isCustomSettingsOpen(type) {
    return Boolean(openCustomSettings.value[type])
  }

  function toggleCustomSettings(type) {
    openCustomSettings.value = { ...openCustomSettings.value, [type]: !openCustomSettings.value[type] }
  }

  function defaultContextWindow(provider) {
    return Number(provider?.models?.[0]?.contextWindow) || 131072
  }

  function modelDefaultOptions(type) {
    const config = modelConfigs.value[type]
    if (!config) return []
    return config.models
      .filter((model) => model.id)
      .map((model) => ({ value: model.id, label: model.name || model.id }))
  }

  function addFallbackModel() {
    if (fallbackModels.value.length >= 5) return
    fallbackModels.value = [...fallbackModels.value, '']
  }

  function removeFallbackModel(index) {
    fallbackModels.value = fallbackModels.value.filter((_, itemIndex) => itemIndex !== index)
  }

  function modelSourceHint(type) {
    const source = modelConfigSources.value[type]
    if (source === 'config') return t('正在使用已保存的模型目录')
    if (source === 'custom') return t('正在使用在线获取的模型目录')
    return t('未自定义模型，正在使用服务商内置模型目录')
  }

  function modelExpandedKey(type, index) {
    return `${type}:${index}`
  }

  function clearExpandedModels(type) {
    const next: any = {}
    for (const [key, value] of Object.entries(expandedModels.value)) {
      if (!key.startsWith(`${type}:`)) next[key] = value
    }
    expandedModels.value = next
  }

  function isModelExpanded(type, index) {
    return Boolean(expandedModels.value[modelExpandedKey(type, index)])
  }

  function toggleModelExpanded(type, index) {
    const key = modelExpandedKey(type, index)
    expandedModels.value = { ...expandedModels.value, [key]: !expandedModels.value[key] }
  }

  function currentInputTypes(model) {
    if (!Array.isArray(model.inputTypes) || model.inputTypes.length === 0) return ['text']
    return model.inputTypes
  }

  function hasInputType(model, type) {
    return currentInputTypes(model).includes(type)
  }

  function toggleInputType(model, type) {
    const types = currentInputTypes(model)
    const next = types.includes(type) ? types.filter((item) => item !== type) : [...types, type]
    model.inputTypes = next.length > 0 ? next : ['text']
  }

  function isModelDragEnabled(type) {
    return modelDrag.value.enabled && modelDrag.value.type === type
  }

  function isModelDragging(type, index) {
    return modelDrag.value.type === type && modelDrag.value.from === index
  }

  function isModelDragOver(type, index) {
    const state = modelDrag.value
    return state.type === type && state.from >= 0 && state.over === index && state.from !== index
  }

  function enableModelDrag(type) {
    modelDrag.value.type = type
    modelDrag.value.enabled = true
  }

  function startModelDrag(type, index, event) {
    if (!isModelDragEnabled(type)) {
      event.preventDefault()
      return
    }
    modelDrag.value.from = index
    modelDrag.value.over = index
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('text/plain', String(index))
    }
  }

  function overModelDrag(type, index) {
    if (modelDrag.value.type !== type || modelDrag.value.from < 0) return
    modelDrag.value.over = index
  }

  function dropModelDrag(type) {
    const state = modelDrag.value
    const config = modelConfigs.value[type]
    if (!config || state.type !== type || state.from < 0) return
    if (state.over >= 0 && state.over < config.models.length && state.from !== state.over) {
      const [moved] = config.models.splice(state.from, 1)
      config.models.splice(state.over, 0, moved)

      const nextExpanded: any = {}
      for (const [key, value] of Object.entries(expandedModels.value)) {
        const [keyType, keyIndex] = key.split(':')
        if (keyType !== type) {
          nextExpanded[key] = value
          continue
        }
        let index = Number(keyIndex)
        if (index === state.from) {
          index = state.over
        } else if (state.from < state.over && index > state.from && index <= state.over) {
          index -= 1
        } else if (state.from > state.over && index >= state.over && index < state.from) {
          index += 1
        }
        nextExpanded[modelExpandedKey(type, index)] = value
      }
      expandedModels.value = nextExpanded
    }
    endModelDrag(type)
  }

  function endModelDrag(type) {
    if (modelDrag.value.type !== type) return
    modelDrag.value = { type: '', enabled: false, from: -1, over: -1 }
  }

  function resetApiKeyVisibility(type) {
    const nextShow = { ...showApiKey.value }
    delete nextShow[type]
    showApiKey.value = nextShow
    const nextRevealed = { ...revealedApiKeys.value }
    delete nextRevealed[type]
    revealedApiKeys.value = nextRevealed
  }

  async function toggleShowApiKey(type) {
    if (showApiKey.value[type]) {
      const revealed = revealedApiKeys.value[type]
      if (revealed !== undefined && (aiApiKeys.value[type] || '') === revealed) {
        aiApiKeys.value = { ...aiApiKeys.value, [type]: SECRET_MASK }
      }
      resetApiKeyVisibility(type)
      return
    }

    const current = (aiApiKeys.value[type] || '').trim()
    if (isSecretMask(current)) {
      const plain = await getAiApiKey(type)
      if (plain) {
        revealedApiKeys.value = { ...revealedApiKeys.value, [type]: plain }
        aiApiKeys.value = { ...aiApiKeys.value, [type]: plain }
      }
    }
    showApiKey.value = { ...showApiKey.value, [type]: true }
  }

  async function testApiKey(provider) {
    const type = provider.type
    const apiKey = (aiApiKeys.value[type] || '').trim()
    if (!apiKey && !provider.hasEnvKey && provider.requiresApiKey !== false) return

    testingApiKey.value = { ...testingApiKey.value, [type]: true }
    apiKeyTestResult.value = { ...apiKeyTestResult.value, [type]: null }

    try {
      const result = await validateApiKey(type, apiKey, {
        baseUrl: (aiBaseUrls.value[type] || '').trim()
      })
      const isValid = typeof result === 'object' && result !== null ? result.valid === true : Boolean(result)
      const detail = typeof result === 'object' && result !== null ? String(result.error || '').trim() : ''
      const status =
        typeof result === 'object' && result !== null && result.status
          ? t('（HTTP {status}）', { status: result.status })
          : ''
      apiKeyTestResult.value = {
        ...apiKeyTestResult.value,
        [type]: isValid
          ? { success: true, message: t('{name} 验证成功', { name: t(provider.name) }) }
          : {
              success: false,
              message: detail
                ? t('{name} 验证失败{status}：{detail}', { name: t(provider.name), status, detail })
                : t('{name} 验证失败，请检查密钥是否正确', { name: t(provider.name) })
            }
      }
    } catch (e) {
      apiKeyTestResult.value = {
        ...apiKeyTestResult.value,
        [type]: { success: false, message: t('验证失败: {error}', { error: e.message }) }
      }
    }

    testingApiKey.value = { ...testingApiKey.value, [type]: false }
  }

  async function testModel(provider, modelId) {
    const type = provider.type
    const model = String(modelId || '').trim()
    if (!model) {
      showError(t('请先填写模型 ID'))
      return
    }
    const key = `${type}::${model}`
    testingModel.value = { ...testingModel.value, [key]: true }
    modelTestResults.value = { ...modelTestResults.value, [key]: null }
    try {
      const result = await aiTestModel(type, model, (aiApiKeys.value[type] || '').trim(), {
        baseUrl: (aiBaseUrls.value[type] || '').trim()
      })
      const ok = typeof result === 'object' && result !== null ? result.valid === true : Boolean(result)
      const detail = typeof result === 'object' && result !== null ? String(result.error || '').trim() : ''
      const status =
        typeof result === 'object' && result !== null && result.status
          ? t('（HTTP {status}）', { status: result.status })
          : ''
      const message = ok
        ? t('{model} 连接正常', { model })
        : detail
          ? t('{model} 连接失败{status}：{detail}', { model, status, detail })
          : t('{model} 连接失败，请检查模型 ID 与密钥', { model })
      modelTestResults.value = { ...modelTestResults.value, [key]: { success: ok, message } }
      if (ok) showSuccess(message)
      else showError(message)
    } catch (e) {
      const message = t('{model} 连接失败：{error}', { model, error: e.message })
      modelTestResults.value = { ...modelTestResults.value, [key]: { success: false, message } }
      showError(message)
    } finally {
      testingModel.value = { ...testingModel.value, [key]: false }
    }
  }

  async function openSystemPromptPreview() {
    systemPromptDialog.value = { visible: true, loading: true, prompt: '', error: '' }
    try {
      const result = await aiSystemPrompt({ toolsEnabled: true })
      const error = result?.success === false ? String(result.error || t('加载系统提示词失败')) : ''
      systemPromptDialog.value = {
        visible: true,
        loading: false,
        prompt: error ? '' : String(result?.prompt || ''),
        error
      }
    } catch (e) {
      systemPromptDialog.value = { visible: true, loading: false, prompt: '', error: e.message }
    }
  }

  function closeSystemPromptPreview() {
    systemPromptDialog.value = { ...systemPromptDialog.value, visible: false }
  }

  const { mergeRemoteModels, refreshModels, resetModels, setModelFetchState } = createProviderModelFetch({
    aiApiKeys,
    aiBaseUrls,
    clearExpandedModels,
    defaultContextWindow,
    modelConfigSources,
    modelConfigs,
    modelFetchMessage,
    modelFetchSuccess,
    modelFetching,
    normalizeModelList
  })

  function addModel(type) {
    const config = modelConfigs.value[type]
    if (!config) return
    config.models.push({ id: '', name: '', inputTypes: ['text', 'image'] })
    expandedModels.value = {
      ...expandedModels.value,
      [modelExpandedKey(type, config.models.length - 1)]: true
    }
  }

  function removeModel(type, index) {
    const config = modelConfigs.value[type]
    if (!config) return

    const [removed] = config.models.splice(index, 1)
    if (removed?.id === config.default) {
      config.default = config.models.find((model) => model.id)?.id || ''
    }

    const nextExpanded: any = {}
    for (const [key, value] of Object.entries(expandedModels.value)) {
      const [keyType, keyIndex] = key.split(':')
      if (keyType !== type) {
        nextExpanded[key] = value
        continue
      }
      const expandedIndex = Number(keyIndex)
      if (expandedIndex < index) nextExpanded[key] = value
      else if (expandedIndex > index) nextExpanded[modelExpandedKey(type, expandedIndex - 1)] = value
    }
    expandedModels.value = nextExpanded
  }

  async function saveProviderCard(provider) {
    const type = provider.type
    const config = modelConfigs.value[type]
    if (!config) return
    const isCustom = provider.custom === true
    const customName = isCustom ? String(provider.name || '').trim() : ''

    if (isCustom && !customName) {
      showError(t('请填写自定义服务商的名称'))
      return
    }

    if (
      pendingProviders.value[type] &&
      !isCustom &&
      !hasStoredApiKey(type) &&
      !provider.hasEnvKey &&
      provider.requiresApiKey !== false
    ) {
      showError(t('请先填写 API Key'))
      return
    }

    const baseUrl = (aiBaseUrls.value[type] || '').trim()
    if (isCustom && !baseUrl) {
      showError(t('请填写自定义服务商的 API 地址'))
      return
    }
    if (!isValidBaseUrl(baseUrl)) {
      showError(t('{name} 的 API 地址必须是有效的 http(s) URL', { name: t(provider.name) }))
      return
    }

    const models = normalizeModelList(config.models)
    if (models.length === 0) {
      showError(t('请至少保留一个模型'))
      return
    }
    const duplicate = models.find((model, index) => models.findIndex((item) => item.id === model.id) !== index)
    if (duplicate) {
      showError(t('模型 ID "{id}" 重复', { id: duplicate.id }))
      return
    }

    config.models = models
    if (!models.some((model) => model.id === config.default)) {
      config.default = models[0].id
    }

    const baselineModels = cloneModelMap()
    const nextModels = cloneModelMap()
    const storedModels = serializeProviderModels(type)
    if (storedModels) nextModels[type] = storedModels
    else nextModels[type] = { default: '', models: [] }

    const baselineKeys = { ...savedApiKeys.value }
    const baselineBaseUrls = { ...savedBaseUrls.value }
    const nextApiKeys = { ...baselineKeys, [type]: (aiApiKeys.value[type] || '').trim() }
    const nextBaseUrls = { ...baselineBaseUrls }
    if (baseUrl) nextBaseUrls[type] = baseUrl.replace(/\/+$/, '')
    else nextBaseUrls[type] = ''

    const baselineCustomProviders = savedCustomProviders.value.map((item) => ({ ...item }))
    const nextCustomProviders = isCustom
      ? aiProviders.value
          .filter((item) => item.custom)
          .map((item) => ({
            id: item.type,
            name: item.type === type ? customName : String(item.name || '').trim() || t('自定义服务商')
          }))
      : null

    providerSaving.value = { ...providerSaving.value, [type]: true }
    try {
      const success = await modelPersistence.run(async () => {
        const savedModelState = modelPersistence.getSavedModelState()
        const baselineProvider = savedModelState?.ai?.provider ?? aiProvider.value
        const nextAiProvider = visibleProviders.value.some((item) => item.type === aiProvider.value)
          ? aiProvider.value
          : type
        aiProvider.value = nextAiProvider
        const base = {
          ai: {
            provider: baselineProvider,
            keys: baselineKeys,
            base_urls: baselineBaseUrls,
            models: baselineModels
          }
        }
        if (nextCustomProviders) (base.ai as any).custom_providers = baselineCustomProviders
        const patch = {
          ai: {
            provider: nextAiProvider,
            keys: nextApiKeys,
            base_urls: nextBaseUrls,
            models: nextModels
          }
        }
        if (nextCustomProviders) (patch.ai as any).custom_providers = nextCustomProviders
        return patchConfig(patch, base)
      })
      if (!success) {
        const detail = await resolveConfigFailureDetail()
        showError(detail ? t('保存失败: {error}', { error: detail }) : t('保存失败，请检查配置'))
        return
      }

      savedApiKeys.value = nextApiKeys
      savedBaseUrls.value = nextBaseUrls
      aiModels.value = nextModels
      if (pendingProviders.value[type]) {
        const nextPending = { ...pendingProviders.value }
        delete nextPending[type]
        pendingProviders.value = nextPending
      }
      await reloadConfig()

      const providers = await getAiProviders()
      if (Array.isArray(providers) && providers.length > 0) {
        aiProviders.value = providers
        savedCustomProviders.value = providers
          .filter((item) => item.custom)
          .map((item) => ({ id: item.type, name: String(item.name || '') }))
      } else if (nextCustomProviders) {
        savedCustomProviders.value = nextCustomProviders.map((item) => ({ ...item }))
      }

      const savedProvider = aiProviders.value.find((item) => item.type === type) || provider
      const { config: savedConfig, initial: savedInitial, source } = createProviderModelConfig(savedProvider)
      modelConfigs.value = { ...modelConfigs.value, [type]: savedConfig }
      initialModelConfigs.value = { ...initialModelConfigs.value, [type]: savedInitial }
      modelConfigSources.value = { ...modelConfigSources.value, [type]: source }
      clearExpandedModels(type)
      showSuccess(t('{name} 配置已保存', { name: t(provider.name) }))
    } catch (e) {
      showError(t('保存失败: {error}', { error: e.message }))
    } finally {
      providerSaving.value = { ...providerSaving.value, [type]: false }
    }
  }

  function cancelProviderCard(provider) {
    const type = provider.type

    aiApiKeys.value = { ...aiApiKeys.value, [type]: savedApiKeys.value[type] || '' }
    aiBaseUrls.value = { ...aiBaseUrls.value, [type]: savedBaseUrls.value[type] || '' }
    resetApiKeyVisibility(type)

    const saved = aiModels.value[type]
    if (saved && Array.isArray(saved.models) && saved.models.length > 0) {
      modelConfigs.value[type] = {
        default: saved.default || saved.models[0].id,
        models: normalizeModelList(saved.models)
      }
      modelConfigSources.value = { ...modelConfigSources.value, [type]: 'config' }
    } else {
      const models = normalizeModelList(provider.models)
      const defaultModel = provider.defaultModel
      modelConfigs.value[type] = {
        default: models.some((model) => model.id === defaultModel) ? defaultModel : models[0]?.id || '',
        models
      }
      modelConfigSources.value = { ...modelConfigSources.value, [type]: 'builtin' }
    }

    setModelFetchState(type, { fetching: false, message: '' })
    apiKeyTestResult.value = { ...apiKeyTestResult.value, [type]: null }
    clearExpandedModels(type)

    if (pendingProviders.value[type] && !hasProviderKey(type)) {
      const nextPending = { ...pendingProviders.value }
      delete nextPending[type]
      pendingProviders.value = nextPending
      expandedProviders.value = { ...expandedProviders.value, [type]: false }
      if (aiProvider.value === type) {
        aiProvider.value = aiProviders.value.find((item) => hasProviderKey(item.type))?.type || ''
      }
    }
  }

  function openProviderDocs(provider) {
    if (provider?.docsUrl) {
      openExternal(provider.docsUrl)
    }
  }

  return {
    addCustomProvider,
    addFallbackModel,
    addModel,
    addProvider,
    addProviderOpen,
    addableProviders,
    aiApiKeys,
    aiBaseUrls,
    aiModels,
    aiProvider,
    aiProviderModel,
    aiProviders,
    apiKeyTestResult,
    canAddCustomProvider,
    cancelProviderCard,
    chatModelOptions,
    clearExpandedModels,
    clearProviderState,
    cloneModelConfig,
    cloneModelMap,
    closeSystemPromptPreview,
    confirmRemoveProvider,
    createProviderModelConfig,
    currentInputTypes,
    defaultContextWindow,
    dropModelDrag,
    enableModelDrag,
    endModelDrag,
    expandedModels,
    expandedProviders,
    fallbackEnabled,
    fallbackModelOptions,
    fallbackModels,
    hasInputType,
    hasProviderKey,
    hasStoredApiKey,
    initModelConfigs,
    initialModelConfigs,
    isCustomSettingsOpen,
    isModelDragEnabled,
    isModelDragOver,
    isModelDragging,
    isModelExpanded,
    isProviderExpanded,
    isSameModelConfig,
    isValidBaseUrl,
    mergeRemoteModels,
    modelConfigSources,
    modelConfigs,
    modelDefaultOptions,
    modelDrag,
    modelExpandedKey,
    modelFetchMessage,
    modelFetchSuccess,
    modelFetching,
    modelSourceHint,
    modelTestResults,
    normalizeModelList,
    openCustomSettings,
    openProviderDocs,
    openSystemPromptPreview,
    overModelDrag,
    pendingProviders,
    providerName,
    providerSaving,
    refreshModels,
    removeFallbackModel,
    removeModel,
    removeProviderMessage,
    removeProviderTarget,
    requestRemoveProvider,
    resetApiKeyVisibility,
    resetModels,
    revealedApiKeys,
    saveProviderCard,
    savedApiKeys,
    savedBaseUrls,
    savedCustomProviders,
    scenarioModelOptions,
    serializeProviderModels,
    setModelFetchState,
    showApiKey,
    startModelDrag,
    systemPromptDialog,
    testApiKey,
    testModel,
    testingApiKey,
    testingModel,
    toggleCustomSettings,
    toggleInputType,
    toggleModelExpanded,
    toggleProviderExpanded,
    toggleShowApiKey,
    visibleProviders
  }
}
