// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { log } from '../../utils'
import { getConfig } from '../config'
import { t } from '../i18n'
import { buildInlineAiMessages, normalizeInlineAiRequest } from '../../../shared/inlineAi'
import { normalizeScenarioModels, parseScenarioModel } from '../../../shared/aiBehavior'
import { getProvider, resolveProviderRuntimeConfig } from './index'
import { normalizeUsage } from './tokens'
import { recordAiUsage } from './usage'
import { estimateUsageCost, resolveModelPrice } from '../../../shared/aiCost'
import { aiErrorHint, classifyAiError } from '../../../shared/aiErrors'

const pending = new Map<any, any>()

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

export async function runOneShotAi({
  messages,
  maxTokens = 2048,
  temperature = 0.3,
  thinking = false,
  shouldStop,
  source = 'inline'
}) {
  if (!Array.isArray(messages) || !messages.length) return fail(t('缺少 AI 消息'), 'config')
  const config = getConfig()
  const { provider, type: providerType, model } = resolveInlineRoute(config)
  if (!provider) {
    return fail(t('未知的 AI Provider: {p0}', { p0: providerType }), 'config')
  }
  const validation = provider.validateConfig()
  if (!validation.valid) {
    return fail(`${provider.name} ${validation.error}`, 'config')
  }

  try {
    const result = await provider.chat(messages, [], {
      model,
      max_tokens: maxTokens,
      temperature,
      thinking,
      shouldStop: typeof shouldStop === 'function' ? shouldStop : undefined
    })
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
    try {
      await recordAiUsage({ source, provider: providerType, model: usedModel, usage, costUSD, calls: 1 })
    } catch (error) {
      log.warn('记录 AI 成本失败:', error.message)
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
  }
}

export async function runInlineAi(payload) {
  const normalized = normalizeInlineAiRequest(payload)
  if (!normalized.ok) {
    return { success: false, error: t(normalized.error, normalized.errorArgs) }
  }
  const { action, text, requestId } = normalized.value

  const entry = { cancelled: false }
  if (requestId) pending.set(requestId, entry)

  try {
    const result = await runOneShotAi({
      messages: buildInlineAiMessages(action, text),
      maxTokens: 2048,
      temperature: 0.3,
      shouldStop: () => entry.cancelled
    })
    if (entry.cancelled) {
      return { success: false, cancelled: true, category: 'cancelled', error: t('已取消') }
    }
    return result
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
