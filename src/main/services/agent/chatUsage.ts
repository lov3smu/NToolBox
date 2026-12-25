import {
  estimateMessagesTokens,
  estimateTextTokens,
  estimateToolCallsTokens,
  estimateToolsTokens,
  normalizeUsage
} from '../ai/tokens'
import { estimateUsageCost, resolveModelPrice } from '../../../shared/aiCost'
import { t } from '../i18n'
import { collectRemainingSteps } from './budget'

const TERMINATION_TEXT = {
  goal_reached: '目标完成',
  cancelled: '用户停止',
  paused: '已暂停',
  max_steps: '达到最大轮次',
  timeout: '执行超时',
  error: '执行异常'
}

function priceFor(providerType, model, provider) {
  try {
    const info = provider?.getModelInfo?.(model) || null
    return resolveModelPrice({
      provider: providerType,
      model,
      inputPrice: info?.inputPrice,
      outputPrice: info?.outputPrice,
      cachedInputPrice: info?.cachedInputPrice,
      cacheWritePrice: info?.cacheWritePrice
    })
  } catch {
    return null
  }
}

function recordUsage(state, rawUsage, messages, tools, output, price = null) {
  if (!state) return
  const usage = state.usage
  const normalized = normalizeUsage(rawUsage)
  const promptTokens = normalized?.prompt_tokens ?? estimateMessagesTokens(messages) + estimateToolsTokens(tools)
  const completionTokens =
    normalized?.completion_tokens ?? estimateTextTokens(output?.content) + estimateToolCallsTokens(output?.tool_calls)

  usage.prompt_tokens += promptTokens
  usage.completion_tokens += completionTokens
  usage.total_tokens += normalized?.total_tokens ?? promptTokens + completionTokens
  usage.cached_tokens = (Number(usage.cached_tokens) || 0) + (normalized?.cached_tokens || 0)
  if (normalized?.reasoning_tokens) {
    usage.reasoning_tokens = (Number(usage.reasoning_tokens) || 0) + normalized.reasoning_tokens
  }
  if (normalized?.cache_creation_tokens) {
    usage.cache_creation_tokens = (Number(usage.cache_creation_tokens) || 0) + normalized.cache_creation_tokens
  }
  usage.calls += 1
  usage.contextTokens = promptTokens
  if (price) {
    const cost = estimateUsageCost(
      {
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        cached_tokens: normalized?.cached_tokens || 0,
        cache_creation_tokens: normalized?.cache_creation_tokens || 0
      },
      price
    )
    usage.costUSD = Math.round(((Number(usage.costUSD) || 0) + cost) * 1000000) / 1000000
  }
  if (!normalized) usage.estimated = true
}

function usageSnapshot(usage) {
  return { ...usage }
}

function buildAgentSummary(state, result) {
  const termination =
    state.termination || (result?.cancelled ? 'cancelled' : result?.success ? 'goal_reached' : 'error')
  const limitations: any[] = []
  if (state.toolFailed > 0) limitations.push(t('{p0} 次工具调用失败，结果可能不完整', { p0: state.toolFailed }))
  if (state.denied > 0) limitations.push(t('{p0} 次写操作被用户拒绝，相关任务未执行', { p0: state.denied }))
  if (state.emptyResults > 0) limitations.push(t('{p0} 次工具返回空结果，请核实查询条件', { p0: state.emptyResults }))
  if (state.injections > 0) {
    limitations.push(t('{p0} 次工具结果包含疑似提示注入内容，已按不可信数据处理', { p0: state.injections }))
  }
  if (termination === 'timeout') limitations.push(t('执行超过时长上限被终止，计划可能未全部完成'))
  if (termination === 'max_steps') {
    const remainingCount = collectRemainingSteps(state.plan).length
    limitations.push(
      remainingCount > 0
        ? t('执行达到最大轮次被终止，还有 {p0} 步未完成', { p0: remainingCount })
        : t('执行达到最大轮次被终止，计划可能未全部完成')
    )
  }
  if (termination === 'cancelled') limitations.push(t('用户手动停止，结果可能不完整'))
  if (termination === 'paused') limitations.push(t('用户暂停执行，结果可能不完整'))
  if (termination === 'error') limitations.push(t('执行过程发生错误，回答可能不完整'))
  if (state.toolCalls === 0 && state.plan) limitations.push(t('未调用工具，结论基于模型已有知识'))
  if (state.fallbackModel) limitations.push(t('主模型请求失败，已使用备用模型 {p0}', { p0: state.fallbackModel }))
  const remainingSteps =
    termination === 'max_steps' || termination === 'paused' ? collectRemainingSteps(state.plan) : []

  return {
    termination,
    terminationText: t(TERMINATION_TEXT[termination] || '已结束'),
    duration: Date.now() - state.startedAt,
    goal: state.plan?.goal || '',
    plannedSteps: state.plan?.steps?.map((step) => step.text || step) || [],
    iterations: state.iterations,
    iterationBudget: state.maxIterations,
    toolCalls: state.toolCalls,
    toolSuccess: state.toolSuccess,
    toolFailed: state.toolFailed,
    tools: state.toolNames,
    retries: state.retries,
    fallback: state.fallbackModel,
    remainingSteps,
    canContinue: (termination === 'max_steps' || termination === 'paused') && remainingSteps.length > 0,
    limitations
  }
}

export { TERMINATION_TEXT, buildAgentSummary, priceFor, recordUsage, usageSnapshot }
