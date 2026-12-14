import {
  PROVIDER_REGISTRY,
  PROVIDER_TYPES,
  PROVIDER_INFO,
  AUTO_PRIORITY,
  getProviderEntry,
  getContextWindow
} from './registry'
import { resolveModelCapabilities } from './thinking'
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
  const runtime: any = {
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
      const normalized: any = { id, name }
      const contextWindow = Number(model.contextWindow)
      if (Number.isFinite(contextWindow) && contextWindow > 0) {
        normalized.contextWindow = Math.floor(contextWindow)
      }
      const maxOutput = Number(model.maxOutput)
      if (Number.isFinite(maxOutput) && maxOutput > 0) {
        normalized.maxOutput = Math.floor(maxOutput)
      }
      if (Array.isArray(model.inputTypes) && model.inputTypes.length > 0) {
        normalized.inputTypes = normalizeModelInputTypes(model.inputTypes)
      }
      if (typeof model.thinking === 'boolean') normalized.thinking = model.thinking
      for (const key of ['inputPrice', 'outputPrice', 'cachedInputPrice', 'cacheWritePrice']) {
        const price = Number(model[key])
        if (Number.isFinite(price) && price >= 0) normalized[key] = price
      }
      return normalized
    })
    .filter(Boolean)
}

// 模型元数据统一补全：显式配置 > 内置目录 > 按模型族推断 > 服务商默认
function enrichModelMetadata(type, model, catalogModel = null) {
  if (!model || typeof model !== 'object') return null
  const id = typeof model.id === 'string' ? model.id.trim() : ''
  if (!id) return null
  const merged: any = {
    ...(catalogModel && typeof catalogModel === 'object' ? catalogModel : {}),
    ...model,
    id,
    name: typeof model.name === 'string' && model.name.trim() ? model.name.trim() : catalogModel?.name || id
  }
  const capabilities = resolveModelCapabilities(type, id)
  const explicitInputTypes =
    Array.isArray(model.inputTypes) && model.inputTypes.length > 0
      ? normalizeModelInputTypes(model.inputTypes)
      : catalogModel?.inputTypes
        ? normalizeModelInputTypes(catalogModel.inputTypes)
        : capabilities.inputTypes
  merged.inputTypes = explicitInputTypes
  const contextWindow = Number(merged.contextWindow)
  merged.contextWindow =
    Number.isFinite(contextWindow) && contextWindow > 0 ? Math.floor(contextWindow) : getContextWindow(type)
  const maxOutput = Number(merged.maxOutput)
  if (Number.isFinite(maxOutput) && maxOutput > 0) merged.maxOutput = Math.floor(maxOutput)
  else delete merged.maxOutput
  if (typeof model.thinking !== 'boolean') delete merged.thinking
  return merged
}

export function resolveProviderModels(type, aiModels: any = {}) {
  const configured = normalizeModelOptions(aiModels?.[type]?.models)
  if (configured.length > 0) {
    const catalog = new Map(getDefaultProviderModels(type).map((model) => [model.id, model]))
    return configured.map((model) => enrichModelMetadata(type, model, catalog.get(model.id))).filter(Boolean)
  }
  return getDefaultProviderModels(type)
    .map((model) => enrichModelMetadata(type, model, null))
    .filter(Boolean)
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
  const result = await provider.listRemoteModels(config.apiKey)
  if (!result?.success || !Array.isArray(result.models)) return result
  const catalog = new Map(getDefaultProviderModels(type).map((model) => [model.id, model]))
  return {
    ...result,
    models: result.models.map((model) => enrichModelMetadata(type, model, catalog.get(model?.id))).filter(Boolean)
  }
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
    const endpointId = key === PROVIDER_TYPES.VOLCENGINE ? String(apiKeys.volcengine_endpoint_id || '').trim() : ''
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
      models: models.map((model) => {
        const capabilities = resolveModelCapabilities(key, model.id, model.inputTypes)
        return {
          ...model,
          inputTypes: capabilities.inputTypes,
          thinking: capabilities.thinking,
          contextWindow: model.contextWindow || getContextWindow(key)
        }
      }),
      defaultModel: config ? resolveProviderDefaultModel(key, config.ai?.models, endpointId) : models[0]?.id || '',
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

const PROVIDER_ENV_KEYS = Object.freeze([
  ...new Set(
    Object.values(PROVIDER_INFO)
      .map((info: any) => info.envKey)
      .filter(Boolean)
  )
])

const providerCatalogCache = new WeakMap<object, { envSignature: string; catalog: any[] }>()
let defaultProviderCatalogCache: { envSignature: string; catalog: any[] } | null = null

function getProviderEnvSignature() {
  return PROVIDER_ENV_KEYS.map((key) => (String(process.env[key] || '').trim() ? '1' : '0')).join('')
}

/**
 * Repeated catalog reads may reuse a per-config snapshot. The config store
 * replaces the config object on every load/write, so identity is the cache
 * key; the env signature covers provider env-key availability. The returned
 * catalog is always cloned so callers cannot mutate cached data.
 */
export function getAvailableProvidersCached(config = null) {
  const envSignature = getProviderEnvSignature()
  const useObjectCache = Boolean(config) && (typeof config === 'object' || typeof config === 'function')
  const cached = useObjectCache ? providerCatalogCache.get(config) : defaultProviderCatalogCache
  if (cached && cached.envSignature === envSignature) return structuredClone(cached.catalog)
  const entry = { envSignature, catalog: getAvailableProviders(config) }
  if (useObjectCache) providerCatalogCache.set(config, entry)
  else defaultProviderCatalogCache = entry
  return structuredClone(entry.catalog)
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
    models: models.map((model) => {
      const capabilities = resolveModelCapabilities(type, model.id, model.inputTypes)
      return {
        ...model,
        inputTypes: capabilities.inputTypes,
        thinking: capabilities.thinking,
        contextWindow: model.contextWindow || getContextWindow(type)
      }
    }),
    defaultModel: resolveProviderDefaultModel(type, config.ai?.models),
    hasApiKey: Boolean(storedKey)
  }
}

export { default as BaseProvider } from './providers/BaseProvider'
export { PROVIDER_REGISTRY }
