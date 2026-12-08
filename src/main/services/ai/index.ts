// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import {
  PROVIDER_REGISTRY,
  PROVIDER_TYPES,
  PROVIDER_INFO,
  AUTO_PRIORITY,
  getProviderEntry,
  getContextWindow
} from './registry'
import { supportsThinking } from './thinking'
import { normalizeModelInputTypes } from '../../../shared/aiAttachments'
import { normalizeAiRetryConfig } from '../../../shared/aiBehavior'
import { isCustomProviderId } from '../../../shared/customProviders'
import { t } from '../i18n'
import { log } from '../../utils'

export { PROVIDER_TYPES, PROVIDER_INFO, AUTO_PRIORITY, getContextWindow }

function applyModelOverrides(provider, config) {
  if (!provider) return provider
  if (Array.isArray(config.models) && config.models.length > 0) {
    provider.models = config.models
  }
  if (config.defaultModel) {
    provider.defaultModel = config.defaultModel
  }
  return provider
}

export function createProvider(type, config: any = {}) {
  const entry = getProviderEntry(type)
  if (!entry) {
    log.error(`未知的 Provider 类型: ${type}`)
    return null
  }
  log.info(`创建 AI Provider: ${type}`)

  const provider = new entry.Provider(config)
  if (config.baseUrl) provider.setBaseUrl(config.baseUrl)
  return applyModelOverrides(provider, config)
}

// 每次调用返回独立实例，避免并发会话共享可变配置（apiKey/baseUrl/models）
export function getProvider(type, config: any = {}) {
  return createProvider(type, config)
}

export function getProviderEnvApiKey(type) {
  const envKey = PROVIDER_INFO[type]?.envKey
  if (!envKey) return ''
  return String(process.env[envKey] || '').trim()
}

export function resolveProviderRuntimeConfig(type, config: any = {}) {
  const apiKeys = config.ai?.keys || {}
  const baseUrls = config.ai?.base_urls || {}
  const endpointId = type === PROVIDER_TYPES.VOLCENGINE ? apiKeys.volcengine_endpoint_id || '' : ''
  const storedKey = typeof apiKeys[type] === 'string' ? apiKeys[type].trim() : ''
  const retry = normalizeAiRetryConfig(config.ai?.retry)
  const runtime = {
    apiKey: storedKey || getProviderEnvApiKey(type),
    baseUrl: typeof baseUrls[type] === 'string' ? baseUrls[type].trim() : '',
    timeout: config.ai?.timeout ? config.ai?.timeout * 1000 : 60000,
    connectionTimeout: config.ai?.connection_timeout ? config.ai?.connection_timeout * 1000 : 10000,
    maxRetries: retry.attempts,
    retryBaseDelay: retry.baseDelayMs,
    models: resolveProviderModels(type, config.ai?.models),
    defaultModel: resolveProviderDefaultModel(type, config.ai?.models, endpointId)
  }
  if (type === PROVIDER_TYPES.MINIMAX) runtime.groupId = apiKeys.minimax_group_id || ''
  if (type === PROVIDER_TYPES.VOLCENGINE) runtime.endpointId = endpointId
  if (isCustomProviderId(type)) runtime.name = resolveCustomProviderName(type, config)
  return runtime
}

function resolveCustomProviderName(type, config) {
  const list = Array.isArray(config?.ai?.custom_providers) ? config.ai.custom_providers : []
  return list.find((item) => item?.id === type)?.name || '自定义服务商'
}

export function getDefaultProviderModels(type) {
  const provider = createProvider(type, { apiKey: '' })
  return provider ? provider.getModels() : []
}

function normalizeModelOptions(models) {
  if (!Array.isArray(models)) return []
  return models
    .map((model) => {
      if (!model || typeof model !== 'object') return null
      const id = typeof model.id === 'string' ? model.id.trim() : ''
      if (!id) return null
      const name = typeof model.name === 'string' && model.name.trim() ? model.name.trim() : id
      const normalized = { id, name }
      const contextWindow = Number(model.contextWindow)
      if (Number.isFinite(contextWindow) && contextWindow > 0) {
        normalized.contextWindow = Math.floor(contextWindow)
      }
      const maxOutput = Number(model.maxOutput)
      if (Number.isFinite(maxOutput) && maxOutput > 0) {
        normalized.maxOutput = Math.floor(maxOutput)
      }
      normalized.inputTypes = normalizeModelInputTypes(model.inputTypes)
      for (const key of ['inputPrice', 'outputPrice']) {
        const price = Number(model[key])
        if (Number.isFinite(price) && price >= 0) normalized[key] = price
      }
      return normalized
    })
    .filter(Boolean)
}

export function resolveProviderModels(type, aiModels: any = {}) {
  const configured = normalizeModelOptions(aiModels?.[type]?.models)
  if (configured.length > 0) return configured
  return getDefaultProviderModels(type)
}

export function resolveProviderDefaultModel(type, aiModels: any = {}, fallbackModel = '') {
  const configured = aiModels?.[type]?.default
  if (typeof configured === 'string' && configured.trim()) return configured.trim()
  if (fallbackModel) return fallbackModel
  return resolveProviderModels(type, aiModels)[0]?.id || ''
}

export async function fetchProviderModels(type, config: any = {}) {
  const provider = createProvider(type, config)
  if (!provider) {
    return { success: false, models: [], error: t('未知的 AI Provider: {p0}', { p0: type }) }
  }
  return provider.listRemoteModels(config.apiKey)
}

export function getAvailableProviders(config = null) {
  const apiKeys = config?.ai?.keys || {}
  const baseUrls = config?.ai?.base_urls || {}
  const providers = Object.entries(PROVIDER_INFO).map(([key, info]) => {
    const models = config ? resolveProviderModels(key, config.ai?.models) : getDefaultProviderModels(key)
    const envKey = info.envKey || ''
    const hasEnvKey = Boolean(envKey && String(process.env[envKey] || '').trim())
    const storedKey = typeof apiKeys[key] === 'string' ? apiKeys[key].trim() : ''
    const baseUrl = typeof baseUrls[key] === 'string' ? baseUrls[key].trim() : ''
    const keyless = info.requiresApiKey === false
    return {
      type: key,
      name: info.name,
      description: info.description,
      requiresGroupId: info.requiresGroupId,
      requiresEndpointId: info.requiresEndpointId,
      requiresApiKey: !keyless,
      docsUrl: info.docsUrl,
      envKey,
      hasEnvKey,
      baseUrl,
      defaultBaseUrl: info.defaultBaseUrl || '',
      models: models.map((model) => ({
        ...model,
        inputTypes: normalizeModelInputTypes(model.inputTypes),
        thinking: supportsThinking(key, model.id),
        contextWindow: model.contextWindow || getContextWindow(key)
      })),
      defaultModel: config ? resolveProviderDefaultModel(key, config.ai?.models) : models[0]?.id || '',
      // 本地服务没有密钥，保存过模型目录或地址即视为已启用
      hasApiKey: keyless ? Boolean(storedKey || baseUrl || models.length > 0) : Boolean(storedKey || hasEnvKey)
    }
  })
  if (!config) return providers

  const customProviders = (Array.isArray(config.ai?.custom_providers) ? config.ai.custom_providers : []).map((entry) =>
    buildCustomProviderInfo(entry, config)
  )
  return [...providers, ...customProviders]
}

function buildCustomProviderInfo(entry, config) {
  const type = entry.id
  const models = resolveProviderModels(type, config.ai?.models)
  const apiKeys = config.ai?.keys || {}
  const baseUrls = config.ai?.base_urls || {}
  const storedKey = typeof apiKeys[type] === 'string' ? apiKeys[type].trim() : ''
  const baseUrl = typeof baseUrls[type] === 'string' ? baseUrls[type].trim() : ''
  return {
    type,
    name: entry.name || '自定义服务商',
    description: '自定义 OpenAI 兼容服务商',
    requiresGroupId: false,
    requiresEndpointId: false,
    requiresApiKey: true,
    docsUrl: '',
    envKey: '',
    hasEnvKey: false,
    baseUrl,
    defaultBaseUrl: baseUrl,
    custom: true,
    models: models.map((model) => ({
      ...model,
      inputTypes: normalizeModelInputTypes(model.inputTypes),
      thinking: false,
      contextWindow: model.contextWindow || getContextWindow(type)
    })),
    defaultModel: resolveProviderDefaultModel(type, config.ai?.models),
    hasApiKey: Boolean(storedKey)
  }
}

export { default as BaseProvider } from './providers/BaseProvider'
export { PROVIDER_REGISTRY }
