import { log } from '../../utils'
import { getConfig } from '../config.js'
import { t } from '../i18n.js'
import { buildInlineAiMessages, normalizeInlineAiRequest } from '../../../shared/inlineAi.js'
import { normalizeScenarioModels, parseScenarioModel } from '../../../shared/aiBehavior.js'
import { getProvider, resolveProviderRuntimeConfig } from './index.js'
import { normalizeUsage } from './tokens.js'
import { recordUsageCost } from './budget.js'
import { estimateUsageCost, resolveModelPrice } from '../../../shared/aiCost.js'
import { aiErrorHint, classifyAiError } from '../../../shared/aiErrors.js'

const pending = new Map()

function fail(error, category) {
  return { success: false, error, category, hint: aiErrorHint(category) }
}

function resolveInlineRoute(config) {
  const scenario = parseScenarioModel(normalizeScenarioModels(config.ai?.agent?.scenario_models).inline)
  if (scenario) {
    const scenarioProvider = getProvider(scenario.provider, resolveProviderRuntimeConfig(scenario.provider, config))
    if (scenarioProvider) {
      const validation = scenarioProvider.validateConfig()
      if (validation.valid) return { provider: scenarioProvider, type: scenario.provider, model: scenario.model }
      log.warn(`就地 AI 场景模型 ${scenario.provider}:${scenario.model} 不可用：${validation.error}`)
    }
  }
  const providerType = config.ai?.provider || 'bailian'
  const provider = getProvider(providerType, resolveProviderRuntimeConfig(providerType, config))
  return { provider, type: providerType, model: provider?.getDefaultModel() }
}

export async function runInlineAi(payload) {
  const normalized = normalizeInlineAiRequest(payload)
  if (!normalized.ok) {
    return { success: false, error: t(normalized.error, normalized.errorArgs) }
  }
  const { action, text, requestId } = normalized.value

  const config = getConfig()
  const { provider, type: providerType, model } = resolveInlineRoute(config)
  if (!provider) {
    return fail(t('未知的 AI Provider: {p0}', { p0: providerType }), 'config')
  }
  const validation = provider.validateConfig()
  if (!validation.valid) {
    return fail(`${provider.name} ${validation.error}`, 'config')
  }

  const entry = { cancelled: false }
  if (requestId) pending.set(requestId, entry)

  try {
    const result = await provider.chat(buildInlineAiMessages(action, text), [], {
      model,
      max_tokens: 2048,
      temperature: 0.3,
      thinking: false,
      shouldStop: () => entry.cancelled
    })
    if (entry.cancelled) {
      return { success: false, cancelled: true, category: 'cancelled', error: t('已取消') }
    }
    if (!result.success) {
      const category = result.category || classifyAiError({ status: result.status, message: result.error })
      return fail(result.error || t('AI 请求失败'), category)
    }
    const content = typeof result.content === 'string' ? result.content.trim() : ''
    if (!content) {
      return fail(t('AI 未返回内容'), 'unknown')
    }
    const usage = normalizeUsage(result.usage)
    const usedModel = result.model || model
    const info = provider.getModelInfo(usedModel)
    const price = resolveModelPrice({
      provider: providerType,
      model: usedModel,
      inputPrice: info?.inputPrice,
      outputPrice: info?.outputPrice
    })
    const costUSD = estimateUsageCost(usage, price)
    if (costUSD > 0) {
      try {
        await recordUsageCost(costUSD)
      } catch (error) {
        log.warn('记录 AI 成本失败:', error.message)
      }
    }
    return {
      success: true,
      content,
      model: usedModel,
      usage,
      costUSD
    }
  } catch (error) {
    log.error('就地 AI 处理失败:', error)
    return fail(error?.message || t('AI 请求失败'), classifyAiError({ code: error?.code, message: error?.message }))
  } finally {
    if (requestId) pending.delete(requestId)
  }
}

export function cancelInlineAi(requestId) {
  if (typeof requestId !== 'string' || !requestId) return false
  const entry = pending.get(requestId)
  if (!entry) return false
  entry.cancelled = true
  return true
}
