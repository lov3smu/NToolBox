import {
  AUTO_PRIORITY,
  PROVIDER_INFO,
  createProvider,
  getProviderEnvApiKey,
  resolveProviderDefaultModel,
  resolveProviderRuntimeConfig
} from './index'
import { getProviderEntry } from './registry'
import { isLocalProviderType, normalizeAiLocalConfig } from '../../../shared/aiLocal'

const MAX_AUTO_TARGETS = 3
const MAX_TARGETS = 5

export function normalizeFallbackTarget(value) {
  if (typeof value !== 'string') return null
  const separator = value.indexOf(':')
  if (separator <= 0) return null
  const provider = value.slice(0, separator).trim().toLowerCase()
  const model = value.slice(separator + 1).trim()
  if (!provider || !model) return null
  return { provider, model }
}

export function resolveFallbackTargets(config, primaryType, primaryModel) {
  if (!config || config.ai?.fallback?.enabled === false) return []
  const pureLocal = normalizeAiLocalConfig(config.ai?.local).pure_mode

  const targets: any[] = []
  const seen = new Set<any>()
  const push = (type, model) => {
    if (!type || !model) return
    const key = `${type}:${model}`
    if (key === `${primaryType}:${primaryModel}` || seen.has(key)) return
    seen.add(key)
    targets.push({ provider: type, model })
  }

  const configured = Array.isArray(config.ai?.fallback?.models) ? config.ai?.fallback?.models : []
  if (configured.length > 0) {
    for (const item of configured) {
      const target = normalizeFallbackTarget(item)
      if (target) push(target.provider, target.model)
    }
    const filtered = pureLocal ? targets.filter((target) => isLocalProviderType(target.provider)) : targets
    return filtered.slice(0, MAX_TARGETS)
  }

  if (pureLocal) return []

  const apiKeys = config.ai?.keys || {}
  for (const type of AUTO_PRIORITY) {
    if (type === primaryType || !PROVIDER_INFO[type]) continue
    const storedKey = typeof apiKeys[type] === 'string' ? apiKeys[type].trim() : ''
    if (!storedKey && !getProviderEnvApiKey(type)) continue
    push(type, resolveProviderDefaultModel(type, config.ai?.models))
    if (targets.length >= MAX_AUTO_TARGETS) break
  }
  return targets
}

export function createFallbackProviders(config, primaryType, primaryModel) {
  const providers: any[] = []
  for (const target of resolveFallbackTargets(config, primaryType, primaryModel)) {
    const entry = getProviderEntry(target.provider)
    if (!entry) continue
    const runtime = resolveProviderRuntimeConfig(target.provider, config)
    if (!runtime.apiKey && entry.requiresApiKey !== false) continue
    const provider = createProvider(target.provider, runtime)
    if (!provider || !provider.validateConfig().valid) continue
    const model = target.model || provider.getDefaultModel()
    if (!model) continue
    providers.push({
      provider,
      model,
      type: target.provider,
      name: runtime.name || entry.name
    })
  }
  return providers
}
