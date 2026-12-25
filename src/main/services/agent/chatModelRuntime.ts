import { log } from '../../utils'
import { getConfig } from '../config'
import { getContextWindow } from '../ai/index'
import { createFallbackProviders } from '../ai/fallback'
import { applyEmbeddedToolCallsToResult, createToolCallContentGate } from '../ai/providers/localToolAdapter'
import {
  normalizeAiAgentMaxIterations,
  normalizeAiAgentParallelTools,
  normalizeAiAgentPlanSteps,
  normalizeAiAgentTimeoutMin,
  normalizeAiMaxAttachments,
  normalizeAiMaxImageMb,
  normalizeAiPersona,
  normalizeAiTemperature,
  normalizeToolLoading
} from '../../../shared/aiBehavior'
import { modelSupportsImage, sanitizeAttachmentMessages } from '../../../shared/aiAttachments'
import { isLocalProviderType, normalizeAiLocalConfig } from '../../../shared/aiLocal'
import { t } from '../i18n'
import { trimToolMessagesForBudget } from './contextTrim'
import { priceFor, recordUsage, usageSnapshot } from './chatUsage'

function getAgentRuntime() {
  const config = getConfig()
  return {
    maxIterations: normalizeAiAgentMaxIterations(config.ai.agent.max_iterations),
    maxPlanSteps: normalizeAiAgentPlanSteps(config.ai.agent.max_plan_steps),
    maxParallelTools: normalizeAiAgentParallelTools(config.ai.agent.max_parallel_tools),
    timeoutMs: normalizeAiAgentTimeoutMin(config.ai.agent.timeout_min) * 60 * 1000,
    toolLoading: normalizeToolLoading(config.ai.agent.tool_loading)
  }
}

// 渲染层可被绕过，发送前按模型能力与附件上限再次校验图片
function sanitizeMessagesForModel(messages, provider, model) {
  const config = getConfig()
  const modelInfo = typeof provider?.getModelInfo === 'function' ? provider.getModelInfo(model) : null
  const { messages: sanitized, removedImages } = sanitizeAttachmentMessages(messages, {
    supportsImage: modelSupportsImage(modelInfo),
    maxImages: normalizeAiMaxAttachments(config.ai?.attachments?.max_count),
    maxImageBytes: normalizeAiMaxImageMb(config.ai?.attachments?.max_image_mb) * 1024 * 1024
  })
  if (removedImages > 0) {
    log.warn(`附件校验：模型 ${provider?.name || ''} ${model} 不支持或超出上限，已剔除 ${removedImages} 张图片`)
  }
  return sanitized
}

function getAiBehavior() {
  const config = getConfig()
  return {
    persona: normalizeAiPersona(config.ai.persona),
    temperature: normalizeAiTemperature(config.ai.temperature)
  }
}

// 纯本地模式绝不允许任何云端备用链路
function filterModelChainForPolicy(chain) {
  if (!Array.isArray(chain)) return chain
  const pureMode = normalizeAiLocalConfig(getConfig().ai?.local).pure_mode
  if (!pureMode) return chain
  return chain.filter((entry, index) => index === 0 || isLocalProviderType(entry?.type))
}

function buildModelChain(provider, providerType, model) {
  const chain = [{ provider, model, type: providerType, name: provider.name }]
  try {
    const config = getConfig()
    chain.push(...createFallbackProviders(config, providerType, model))
  } catch (error) {
    log.warn('解析备用模型失败:', error.message)
  }
  return filterModelChainForPolicy(chain)
}

// 会话开始时构建一次备用链；后续迭代从当前生效的模型开始轮转，避免每轮重建 Provider
function orderChainFrom(chain, provider) {
  if (!Array.isArray(chain) || chain.length <= 1) return chain
  const index = chain.findIndex((entry) => entry.provider === provider)
  if (index <= 0) return chain
  return [...chain.slice(index), ...chain.slice(0, index)]
}

async function runAgentModelRequest(chain, messages, tools, options, onChunk, state, shouldStop) {
  let last = null

  for (let index = 0; index < chain.length; index += 1) {
    const active = chain[index]
    if (index > 0) {
      const label = `${active.name} · ${active.model}`
      state.fallbackProvider = active.type
      state.fallbackModel = label
      state.fallbackContextWindow =
        active.provider.getModelInfo(active.model)?.contextWindow || getContextWindow(active.type)
      log.warn(`主模型请求失败，切换到备用模型: ${label}`)
      if (typeof options.trace?.addReflection === 'function') {
        options.trace.addReflection({
          name: '模型降级',
          status: 'warning',
          text: `主模型请求失败，已切换到备用模型 ${label}`
        })
      }
      if (onChunk) {
        onChunk({ kind: 'status', text: `主模型不可用，已切换到备用模型 ${label}`, source: 'model' })
      }
    }

    let contentGate = null
    let requestOnChunk = onChunk
    if (
      typeof active.provider.chatStreamOnce !== 'function' &&
      typeof onChunk === 'function' &&
      Array.isArray(tools) &&
      tools.length > 0
    ) {
      contentGate = createToolCallContentGate(tools, (text) => onChunk({ kind: 'content', text }))
      requestOnChunk = (event) => {
        if (event?.kind === 'content') {
          contentGate.push(event.text || '')
          return
        }
        onChunk(event)
      }
    }
    let result = await active.provider.chatStream(
      sanitizeMessagesForModel(messages, active.provider, active.model),
      tools,
      {
        ...options,
        model: active.model,
        onRetry: (info) => {
          state.retries += 1
          log.warn(`模型请求重试 ${info.attempt}/${info.retries}（${info.error}），等待 ${info.delay}ms`)
          if (typeof options.onRetry === 'function') options.onRetry(info)
        }
      },
      requestOnChunk
    )
    contentGate?.flush()
    if (result?.success && Array.isArray(tools) && tools.length > 0) {
      result = applyEmbeddedToolCallsToResult(result, tools)
    }

    last = { result, active }
    if (!result || result.success || result.cancelled || result.emitted || shouldStop()) return last
    if (index === chain.length - 1) return last
  }

  return last
}

// 非流式辅助请求（规划/记忆抽取/就地 AI）同样遵循纯本地过滤与备用模型链
async function runChatWithFallback({ provider, providerType = '', model, messages, tools = [], options = {} }: any) {
  const chain = filterModelChainForPolicy(buildModelChain(provider, providerType, model))
  let last = { result: null, active: null }
  for (let index = 0; index < chain.length; index += 1) {
    const active = chain[index]
    if (typeof options.shouldStop === 'function' && options.shouldStop()) {
      return { result: { success: false, cancelled: true, error: t('已停止') }, active }
    }
    let result = await active.provider.chat(sanitizeMessagesForModel(messages, active.provider, active.model), tools, {
      ...options,
      model: active.model
    })
    if (result?.success && Array.isArray(tools) && tools.length > 0) {
      result = applyEmbeddedToolCallsToResult(result, tools)
    }
    last = { result, active }
    if (result?.success) return last
  }
  return last
}

const STEP_LIMIT_FINAL_PROMPT =
  '【系统】本轮已达到最大工具调用轮次，不能再调用工具。请基于以上执行结果，直接总结已完成的工作、未完成的部分和下一步建议，使用 Markdown 输出。'

const TIMEOUT_FINAL_PROMPT =
  '【系统】本轮执行已超过时长上限，不能再调用工具。请基于以上执行结果，直接总结已完成的工作、未完成的部分和下一步建议，使用 Markdown 输出。'

function timeoutMessage(state) {
  return `已超过单次任务时长上限（${Math.round(state.timeout / 1000)} 秒），已停止执行`
}

async function finishAtStepLimit(
  provider,
  messages,
  options,
  onChunk,
  state,
  shouldStop,
  prompt = STEP_LIMIT_FINAL_PROMPT
) {
  if (typeof state?.onPhase === 'function') {
    state.onPhase('finalizing', t('正在整理最终回复'))
  }
  const model = options.model || provider.getDefaultModel()
  const chain = filterModelChainForPolicy(
    orderChainFrom(options.modelChain, provider) || buildModelChain(provider, options.providerType || '', model)
  )
  const finalMessages = [...messages, { role: 'user', content: prompt }]
  const finalContextWindow =
    provider.getModelInfo?.(model)?.contextWindow || getContextWindow(options.providerType || '')
  trimToolMessagesForBudget(finalMessages, { contextWindow: finalContextWindow })
  // 收尾请求只受用户停止约束，避免刚触发截止时间就被立即取消
  const finalOptions = { ...options, shouldStop }
  const outcome = await runAgentModelRequest(chain, finalMessages, [], finalOptions, onChunk, state, shouldStop)
  const result = outcome?.result
  if (!result?.success) {
    const fallbackError =
      state.termination === 'timeout' ? t('执行超时，且未能生成收尾总结') : t('已达到最大执行轮次，且未能生成收尾总结')
    return { success: false, content: '', error: result?.error || fallbackError }
  }
  recordUsage(
    state,
    result.usage,
    finalMessages,
    [],
    result,
    priceFor(
      outcome?.active?.type || options.providerType || '',
      outcome?.active?.model || model,
      outcome?.active?.provider || provider
    )
  )
  if (onChunk) onChunk({ kind: 'usage', usage: usageSnapshot(state.usage) })
  return { ...result, content: result.content || '' }
}

export {
  TIMEOUT_FINAL_PROMPT,
  buildModelChain,
  filterModelChainForPolicy,
  finishAtStepLimit,
  getAgentRuntime,
  getAiBehavior,
  orderChainFrom,
  runAgentModelRequest,
  runChatWithFallback,
  sanitizeMessagesForModel,
  timeoutMessage
}
