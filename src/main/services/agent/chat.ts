import { log } from '../../utils'
import { getConfig } from '../config'
import {
  getProvider,
  createProvider,
  getAvailableProviders,
  fetchProviderModels,
  getDefaultProviderModels,
  resolveProviderModels,
  resolveProviderDefaultModel,
  getProviderEnvApiKey,
  getContextWindow,
  PROVIDER_TYPES,
  PROVIDER_INFO
} from '../ai/index'
import { estimateToolsTokens } from '../ai/tokens'
import { buildMemoryPrompt } from './memory'
import { getProviderConfig, resolveScenarioRoute } from './providerRoutes'
import { buildSystemPrompt, extractLastUserText } from './prompts'
import { buildTaskContextBlock } from './taskContext'
import { buildRepoMap } from './repoMap'
import { collectRemainingSteps, computeIterationBudget } from './budget'
import { recordAiUsage } from '../ai/usage'
import { formatCostUSD } from '../../../shared/aiCost'
import { aiErrorHint, classifyAiError } from '../../../shared/aiErrors'
import { trimToolMessagesForBudget } from './contextTrim'
import { needsApproval, summarizeToolArgs } from './toolPolicy'
import { runToolCalls } from './toolExecution'
import { createFileMap, syncFileMap } from './fileMap'
import { isSecretMask } from '../../../shared/secrets'
import { detectPromptInjection, isUntrustedTool, wrapUntrustedContent } from './promptSafety'
import { notify } from '../notifications'
import { t } from '../i18n'
import { buildAgentSummary, priceFor, recordUsage, usageSnapshot } from './chatUsage'
import { captureConversationMemory } from './chatMemory'
import {
  budgetToolResult,
  buildInjectionReflection,
  createToolContext,
  executeToolCall,
  getAllToolDefinitions,
  reflectOnToolResult,
  requestToolApproval,
  resolveIterationTools,
  stringifyToolResult,
  summarizeToolResult,
  toolRuntimeOptions,
  toolsHintForContext
} from './chatTools'
import {
  advancePlanStep,
  completePlanStep,
  emitPlanUpdate,
  generatePlan,
  reflectOnProgress,
  settlePlan,
  setPlanStepState
} from './chatPlan'
import {
  TIMEOUT_FINAL_PROMPT,
  buildModelChain,
  finishAtStepLimit,
  getAgentRuntime,
  getAiBehavior,
  orderChainFrom,
  runAgentModelRequest,
  sanitizeMessagesForModel,
  timeoutMessage
} from './chatModelRuntime'

const LONG_TASK_NOTIFY_MS = 60 * 1000
// 剩余轮次低于该比例时向模型注入一次收束提醒
const BUDGET_WARN_RATIO = 0.8

function createAgentState(plan, options: any = {}) {
  const runtime = options.runtime || getAgentRuntime()
  const timeout = Number(options.agentTimeout) > 0 ? Number(options.agentTimeout) : runtime.timeoutMs
  const startedAt = Number(options.startedAt) > 0 ? Number(options.startedAt) : Date.now()
  return {
    plan,
    planCursor: 0,
    planMaxSteps: runtime.maxPlanSteps,
    fileMap: createFileMap(),
    planRevisions: 0,
    assessments: 0,
    budgetWarned: false,
    onPlanChange: null,
    timeout,
    configuredMaxIterations: runtime.maxIterations,
    maxIterations: runtime.maxIterations,
    maxParallelTools: runtime.maxParallelTools,
    startedAt,
    deadline: startedAt + timeout,
    iterations: 0,
    toolCalls: 0,
    toolSuccess: 0,
    toolFailed: 0,
    denied: 0,
    emptyResults: 0,
    injections: 0,
    toolNames: [],
    reflections: [],
    retries: 0,
    fallbackProvider: '',
    fallbackModel: '',
    fallbackContextWindow: 0,
    termination: null,
    timeoutNotified: false,
    usage: {
      prompt_tokens: 0,
      completion_tokens: 0,
      total_tokens: 0,
      cached_tokens: 0,
      calls: 0,
      contextTokens: 0,
      costUSD: 0,
      estimated: false
    }
  }
}

async function chatWithToolsInternal(messages, options: any = {}, iteration = 0) {
  const { providerType, providerConfig } = getProviderConfig(options.provider)
  const provider = getProvider(providerType, providerConfig)

  if (!provider) {
    return {
      success: false,
      error: `未知的 AI Provider: ${providerType}`,
      category: 'config',
      hint: aiErrorHint('config')
    }
  }

  const validation = provider.validateConfig()
  if (!validation.valid) {
    return {
      success: false,
      error: `${provider.name} ${validation.error}，请在设置中配置`,
      category: 'config',
      hint: aiErrorHint('config')
    }
  }

  const configuredMaxIterations = Number(options.maxIterations)
  const maxIterations =
    Number.isFinite(configuredMaxIterations) && configuredMaxIterations > 0
      ? Math.floor(configuredMaxIterations)
      : getAgentRuntime().maxIterations
  if (iteration >= maxIterations) {
    return { success: false, error: `已达到最大执行轮次（${maxIterations}），已停止自动循环` }
  }

  log.debug(`[chatWithTools] provider=${provider.name} messages=${messages.length}`)

  const model = options.model || provider.getDefaultModel()
  const toolsEnabled = options.toolsEnabled !== false
  const toolContext = toolsEnabled ? options.toolContext || null : null
  const contextWindow = provider.getModelInfo?.(model)?.contextWindow || getContextWindow(providerType)
  const tools = resolveIterationTools(toolContext, contextWindow)
  trimToolMessagesForBudget(messages, {
    contextWindow,
    toolsTokens: estimateToolsTokens(tools)
  })

  const result = await provider.chat(sanitizeMessagesForModel(messages, provider, model), tools, {
    model,
    ...options
  })

  if (!result.success) return result

  if (result.tool_calls && result.tool_calls.length > 0) {
    log.debug(`[chatWithTools] tool_calls=${result.tool_calls.length}`)

    const assistantMessage: any = {
      role: 'assistant',
      content: result.content || '',
      tool_calls: result.tool_calls
    }
    // DeepSeek/MiniMax/Kimi 在工具调用多轮中要求回传 reasoning_content，否则返回 400
    if (result.thinking) assistantMessage.reasoning_content = result.thinking
    messages.push(assistantMessage)

    for (const call of result.tool_calls) {
      log.debug(`执行工具: ${call.function.name}`)
      const runtime = {
        provider,
        providerType,
        model,
        workspacePath: options.workspacePath,
        snapshots: options.snapshots,
        approvalPolicy: options.approvalPolicy,
        isToolAllowed: options.isToolAllowed,
        requestApproval: options.requestApproval,
        toolCallId: call.id,
        runChat: chat,
        allowedTools: options.allowedTools,
        ...toolRuntimeOptions(toolContext, null)
      }
      const approval = await requestToolApproval(call.function.name, call.function.arguments, runtime)
      const toolResult = approval.approved
        ? await executeToolCall(call.function.name, call.function.arguments, runtime)
        : { success: false, denied: true, error: approval.error }
      log.debug(`工具执行结果: ${toolResult.success ? 'success' : 'failed'}`)
      const budgeted =
        call.function.name === 'result-read'
          ? { content: stringifyToolResult(toolResult), truncated: false, resultId: '' }
          : await budgetToolResult(toolResult, call.id, options.toolResults, {
              tool: call.function.name,
              conversationId: options.conversationId
            })
      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        content: wrapUntrustedContent(call.function.name, budgeted.content)
      })
    }

    return await chatWithToolsInternal(messages, { model, ...options }, iteration + 1)
  }

  return result
}

async function chatWithTools(messages, options: any = {}) {
  const toolsEnabled = options.toolsEnabled !== false
  const allTools = toolsEnabled ? options.tools || (await getAllToolDefinitions()) : []
  const toolMode = toolsEnabled && !options.tools ? getAgentRuntime().toolLoading : 'all'
  const toolContext = toolsEnabled
    ? createToolContext(allTools, { mode: toolMode, seedNames: options.activeTools })
    : null
  const promptTools = resolveIterationTools(toolContext, 0)
  const memoryBlock = await buildMemoryPrompt(options.workspacePath, toolsEnabled, extractLastUserText(messages))
  const behavior = getAiBehavior()
  const hasFileTools = promptTools.some((tool) => (tool?.function?.name || tool?.name) === 'file-ops')
  const repoMap = toolsEnabled && hasFileTools ? await buildRepoMap(options.workspacePath) : ''
  const taskContextBlock = await buildTaskContextBlock(options.workspacePath, options.taskContext)
  const systemPrompt = buildSystemPrompt(
    toolsEnabled,
    options.contextSummary,
    promptTools,
    options.workspacePath,
    memoryBlock,
    behavior.persona,
    repoMap,
    toolsHintForContext(toolContext),
    taskContextBlock
  )
  const messagesWithSystem = [{ role: 'system', content: systemPrompt }, ...messages]
  const behaviorOptions = behavior.temperature === null ? options : { ...options, temperature: behavior.temperature }
  const allowedTools = Array.isArray(options.tools)
    ? new Set(options.tools.map((tool) => tool?.function?.name).filter(Boolean))
    : null

  return chatWithToolsInternal(messagesWithSystem, { ...behaviorOptions, toolContext, allowedTools })
}

export async function chat(messages, options: any = {}) {
  return chatWithTools(messages, options)
}

export async function chatStream(messages, options: any = {}, onChunk) {
  const startedAt = Date.now()
  const { providerType, providerConfig } = getProviderConfig(options.provider)
  const provider = getProvider(providerType, providerConfig)

  if (!provider) {
    return {
      success: false,
      error: `未知的 AI Provider: ${providerType}`,
      category: 'config',
      hint: aiErrorHint('config')
    }
  }

  const validation = provider.validateConfig()
  if (!validation.valid) {
    return {
      success: false,
      error: `${provider.name} ${validation.error}，请在设置中配置`,
      category: 'config',
      hint: aiErrorHint('config')
    }
  }

  const toolsEnabled = options.toolsEnabled !== false
  const model = options.model || provider.getDefaultModel()
  const safeMessages = sanitizeMessagesForModel(messages, provider, model)
  if (typeof options.trace?.setGoal === 'function') options.trace.setGoal(extractLastUserText(safeMessages))
  const allTools = toolsEnabled ? options.tools || (await getAllToolDefinitions()) : []
  const toolMode = toolsEnabled && !options.tools ? getAgentRuntime().toolLoading : 'all'
  const toolContext = toolsEnabled
    ? createToolContext(allTools, { mode: toolMode, seedNames: options.activeTools })
    : null
  const promptWindow = provider.getModelInfo?.(model)?.contextWindow || getContextWindow(providerType)
  const promptTools = resolveIterationTools(toolContext, promptWindow)
  const memoryBlock = await buildMemoryPrompt(options.workspacePath, toolsEnabled, extractLastUserText(safeMessages))
  const behavior = getAiBehavior()
  const hasFileTools = promptTools.some((tool) => (tool?.function?.name || tool?.name) === 'file-ops')
  const repoMap = toolsEnabled && hasFileTools ? await buildRepoMap(options.workspacePath) : ''
  const taskContextBlock = await buildTaskContextBlock(options.workspacePath, options.taskContext)
  const systemPrompt = buildSystemPrompt(
    toolsEnabled,
    options.contextSummary,
    promptTools,
    options.workspacePath,
    memoryBlock,
    behavior.persona,
    repoMap,
    toolsHintForContext(toolContext),
    taskContextBlock
  )
  const messagesWithSystem = [{ role: 'system', content: systemPrompt }, ...safeMessages]

  if (typeof options.shouldStop === 'function' && options.shouldStop()) {
    return { success: false, cancelled: true, content: '', error: t('已停止') }
  }

  const runtime = getAgentRuntime()
  const userShouldStop = typeof options.shouldStop === 'function' ? options.shouldStop : () => false
  const taskTimeout = Number(options.agentTimeout) > 0 ? Number(options.agentTimeout) : runtime.timeoutMs
  const deadline = startedAt + taskTimeout
  const plannerShouldStop = () => userShouldStop() || Date.now() >= deadline
  const plannerRoute = toolsEnabled ? resolveScenarioRoute('planner') : null
  const planResult = toolsEnabled
    ? await generatePlan(plannerRoute?.provider || provider, safeMessages, promptTools, {
        model: plannerRoute?.model || model,
        shouldStop: plannerShouldStop,
        contextSummary: options.contextSummary,
        conversationId: options.conversationId,
        maxPlanSteps: runtime.maxPlanSteps
      })
    : null
  const state = createAgentState(planResult?.plan || null, { ...options, runtime, startedAt })
  state.maxIterations = computeIterationBudget(state.plan, runtime.maxIterations)
  // 统一停止判定：用户停止优先，其次为任务截止时间，超时只提示一次并保留收尾机会
  const emitDeadline = () => {
    if (!onChunk) return
    onChunk({
      kind: 'deadline',
      elapsedMs: Math.max(0, Date.now() - state.startedAt),
      timeoutMs: Math.max(0, state.deadline - state.startedAt)
    })
  }
  const shouldStop = () => {
    if (userShouldStop()) return true
    if (Date.now() >= state.deadline) {
      if (!state.timeoutNotified) {
        state.timeoutNotified = true
        state.termination = 'timeout'
        if (onChunk) onChunk({ kind: 'status', text: timeoutMessage(state), source: 'system' })
      }
      emitDeadline()
      return true
    }
    return false
  }
  state.onPlanChange = (plan) => {
    if (onChunk) onChunk({ kind: 'plan', plan })
    if (typeof options.trace?.setPlan === 'function') options.trace.setPlan(plan)
  }

  if (planResult) {
    recordUsage(
      state,
      planResult.usage,
      planResult.messages,
      [],
      { content: planResult.content },
      priceFor(plannerRoute?.type || providerType, plannerRoute?.model || model, plannerRoute?.provider || provider)
    )
    if (onChunk) onChunk({ kind: 'usage', usage: usageSnapshot(state.usage) })
  }
  if (typeof options.trace?.setPlan === 'function') options.trace.setPlan(state.plan)
  emitPlanUpdate(state)
  emitDeadline()

  const streamOptions = {
    ...options,
    providerType,
    model,
    modelChain: buildModelChain(provider, providerType, model),
    shouldStop,
    userShouldStop
  }
  if (behavior.temperature !== null) streamOptions.temperature = behavior.temperature
  const result = await chatStreamInternal(provider, messagesWithSystem, toolContext, streamOptions, onChunk, state)

  if (!state.termination) {
    state.termination = result?.cancelled ? 'cancelled' : result?.success ? 'goal_reached' : 'error'
  }
  settlePlan(state, state.termination)

  const summary = buildAgentSummary(state, result)
  const shouldSummarize = Boolean(state.plan) || state.toolCalls > 0 || state.termination !== 'goal_reached'
  if (shouldSummarize && onChunk) onChunk({ kind: 'summary', summary })

  const elapsed = Date.now() - startedAt
  if (elapsed >= LONG_TASK_NOTIFY_MS && state.termination !== 'cancelled' && state.termination !== 'paused') {
    const titles = {
      goal_reached: t('AI 任务完成'),
      error: t('AI 任务失败'),
      timeout: t('AI 任务超时结束'),
      max_steps: t('AI 任务达到步数上限')
    }
    const levels = { goal_reached: 'success', error: 'error', timeout: 'warning', max_steps: 'warning' }
    void notify('agent_done', {
      title: titles[state.termination] || t('AI 任务结束'),
      body: t('用时约 {minutes} 分钟，工具调用 {count} 次', {
        minutes: Math.max(1, Math.round(elapsed / 60000)),
        count: state.toolCalls
      }),
      level: levels[state.termination] || 'info',
      target: options.conversationId ? `/chat?session=${encodeURIComponent(options.conversationId)}` : ''
    })
  }

  const modelInfo = provider.getModels()?.find((item) => item.id === model)
  const fileChanges = typeof options.snapshots?.entries === 'function' ? options.snapshots.entries() : []

  if (toolsEnabled && result?.success && !result?.cancelled) {
    const memoryUsage = await captureConversationMemory({
      provider,
      model,
      messages,
      reply: result.content,
      workspacePath: options.workspacePath
    })
    if (memoryUsage) {
      // 记忆抽取不参与主对话上下文，保留最后一次主请求的 contextTokens
      const contextTokens = state.usage.contextTokens
      recordUsage(state, memoryUsage, [], [], {}, priceFor(providerType, model, provider))
      state.usage.contextTokens = contextTokens
    }
  }

  let budgetStatus = null
  const costUSD = Number(state.usage.costUSD) || 0
  if (costUSD > 0 || state.usage.calls > 0) {
    try {
      budgetStatus = await recordAiUsage({
        source: 'chat',
        provider: providerType,
        model,
        sessionId: options.conversationId,
        usage: state.usage,
        costUSD,
        calls: state.usage.calls
      })
    } catch (error) {
      log.warn('记录 AI 成本失败:', error.message)
    }
  }
  if (budgetStatus?.crossed) {
    const exceeded = budgetStatus.crossed === 'exceeded'
    const text = exceeded
      ? t('本月 AI 用量已花费 {cost}，已超过月度预算 {limit}', {
          cost: formatCostUSD(budgetStatus.spentUSD),
          limit: formatCostUSD(budgetStatus.limitUSD)
        })
      : t('本月 AI 用量已花费 {cost}，达到月度预算 {limit} 的 80%', {
          cost: formatCostUSD(budgetStatus.spentUSD),
          limit: formatCostUSD(budgetStatus.limitUSD)
        })
    if (onChunk) onChunk({ kind: 'status', text, source: 'system' })
    void notify('budget_alert', { title: t('AI 预算提醒'), body: text })
  }

  const finalResult = {
    ...result,
    termination: state.termination,
    summary: shouldSummarize ? summary : undefined,
    plan: state.plan,
    reflections: state.reflections,
    usage: usageSnapshot(state.usage),
    budget: budgetStatus
      ? {
          month: budgetStatus.month,
          spentUSD: budgetStatus.spentUSD,
          limitUSD: budgetStatus.limitUSD,
          level: budgetStatus.level
        }
      : null,
    fileChanges,
    traceId: options.trace?.id || null,
    fallback: state.fallbackModel ? { provider: state.fallbackProvider, model: state.fallbackModel } : null,
    contextWindow: state.fallbackContextWindow || modelInfo?.contextWindow || getContextWindow(providerType)
  }

  if (!finalResult.success && !finalResult.cancelled) {
    if (!finalResult.category) {
      finalResult.category =
        state.termination === 'timeout' ? 'timeout' : classifyAiError({ message: finalResult.error })
    }
    finalResult.hint = aiErrorHint(finalResult.category)
  }
  return finalResult
}

async function chatStreamInternal(provider, messages, toolContext, options, onChunk, state, iteration = 0) {
  const model = options.model || provider.getDefaultModel()
  const shouldStop = typeof options.shouldStop === 'function' ? options.shouldStop : () => false
  const userShouldStop = typeof options.userShouldStop === 'function' ? options.userShouldStop : shouldStop
  const isPaused = typeof options.isPaused === 'function' ? options.isPaused : () => false

  const emitDeadline = () => {
    if (!onChunk) return
    onChunk({
      kind: 'deadline',
      elapsedMs: Math.max(0, Date.now() - state.startedAt),
      timeoutMs: Math.max(0, state.deadline - state.startedAt)
    })
  }

  const stopResult = (content = '') => {
    if (state.termination === 'timeout') {
      return { success: false, content, error: timeoutMessage(state) }
    }
    if (isPaused()) {
      state.termination = 'paused'
      return { success: false, cancelled: true, paused: true, content, error: t('已暂停') }
    }
    state.termination = 'cancelled'
    return { success: false, cancelled: true, content, error: t('已停止') }
  }

  if (shouldStop() || isPaused()) {
    // 截止时间触发时仍给模型一次无工具的收尾机会，超时只中断执行不丢弃进度
    if (state.termination === 'timeout') {
      return await finishAtStepLimit(provider, messages, options, onChunk, state, userShouldStop, TIMEOUT_FINAL_PROMPT)
    }
    return stopResult()
  }

  if (iteration >= state.maxIterations) {
    state.termination = 'max_steps'
    if (onChunk) {
      const remaining = collectRemainingSteps(state.plan).length
      const suffix = remaining ? `，还有 ${remaining} 步未完成` : ''
      onChunk({
        kind: 'status',
        text: `已达到本轮执行预算（${state.maxIterations} 轮）${suffix}，正在总结当前进度`,
        source: 'system'
      })
    }
    return await finishAtStepLimit(provider, messages, options, onChunk, state, userShouldStop)
  }

  state.iterations = iteration + 1
  if (onChunk) {
    onChunk({
      kind: 'progress',
      iteration: state.iterations,
      maxIterations: state.maxIterations,
      remainingSteps: collectRemainingSteps(state.plan).length
    })
  }

  // 接近轮次上限时提醒模型主动收束，只注入一次
  const remainingRounds = Math.max(0, state.maxIterations - iteration)
  if (
    !state.budgetWarned &&
    state.maxIterations > 0 &&
    state.iterations >= Math.ceil(state.maxIterations * BUDGET_WARN_RATIO)
  ) {
    state.budgetWarned = true
    messages.push({
      role: 'user',
      content: `[系统] 本轮执行接近轮次上限：剩余 ${remainingRounds} 轮（共 ${state.maxIterations} 轮）。请减少非必要工具调用，优先完成关键步骤；如果信息已经足够，请直接给出最终答复。`
    })
    if (onChunk) {
      onChunk({
        kind: 'status',
        text: t('执行接近轮次上限（剩余 {p0} 轮），已提示模型收束', { p0: remainingRounds }),
        source: 'system'
      })
    }
  }

  // 运行中追加的补充指令在轮次边界注入，既不改写已发出的请求，也不打断工具批次
  const instructions = typeof options.takeInstructions === 'function' ? options.takeInstructions() : []
  if (Array.isArray(instructions) && instructions.length > 0) {
    const list = instructions
      .slice(0, 10)
      .map((item, index) => `${index + 1}. ${item}`)
      .join('\n')
    messages.push({
      role: 'user',
      content: `[用户补充指令] 用户在本轮任务运行中补充了以下要求，请在后续步骤中遵守；必要时调整计划：\n${list}`
    })
  }

  log.debug(`[chatStream] provider=${provider.name} messages=${messages.length} iteration=${iteration}`)

  // 备用链在会话开始时构建一次，后续迭代复用，避免每轮重建 Provider
  const chain =
    orderChainFrom(options.modelChain, provider) || buildModelChain(provider, options.providerType || '', model)
  const windowProvider = chain[0]?.provider || provider
  const windowModel = chain[0]?.model || model
  const contextWindow =
    windowProvider.getModelInfo?.(windowModel)?.contextWindow ||
    getContextWindow(chain[0]?.type || options.providerType)
  // 每轮按当前激活集重新计算工具，tool-search 或未知工具晋升后下一轮即可见
  const tools = resolveIterationTools(toolContext, contextWindow)
  const trim = trimToolMessagesForBudget(messages, {
    contextWindow,
    toolsTokens: estimateToolsTokens(tools)
  })
  if (trim.trimmed > 0 && onChunk) {
    onChunk({
      kind: 'status',
      text: t('上下文接近窗口上限，已省略 {p0} 条较早的工具结果（可用 result-read 重新读取）', {
        p0: trim.trimmed
      }),
      source: 'system'
    })
  }
  const outcome = await runAgentModelRequest(chain, messages, tools, options, onChunk, state, shouldStop)
  const result = outcome?.result || { success: false, error: '模型请求失败' }
  const active = outcome?.active || chain[0]

  recordUsage(
    state,
    result?.usage,
    messages,
    tools,
    result,
    priceFor(active?.type || options.providerType || '', active?.model || model, active?.provider || provider)
  )
  if (onChunk) onChunk({ kind: 'usage', usage: usageSnapshot(state.usage) })

  if (!result.success) {
    if (state.termination === 'timeout') {
      return await finishAtStepLimit(provider, messages, options, onChunk, state, userShouldStop, TIMEOUT_FINAL_PROMPT)
    }
    if (result.cancelled) state.termination = 'cancelled'
    return result
  }

  if (result.tool_calls && result.tool_calls.length > 0) {
    log.debug(`[chatStream] tool_calls=${result.tool_calls.length}`)

    const assistantMessage: any = {
      role: 'assistant',
      content: result.content || '',
      tool_calls: result.tool_calls
    }
    // DeepSeek/MiniMax/Kimi 在工具调用多轮中要求回传 reasoning_content，否则返回 400
    if (result.thinking) assistantMessage.reasoning_content = result.thinking
    messages.push(assistantMessage)

    const planned: any[] = []
    for (const call of result.tool_calls) {
      if (shouldStop()) return stopResult(result.content || '')

      const toolName = call.function.name
      log.debug(`执行工具: ${toolName}`)

      const runtime = {
        provider: active.provider,
        providerType: active.type,
        model: active.model,
        workspacePath: options.workspacePath,
        snapshots: options.snapshots,
        approvalPolicy: options.approvalPolicy,
        isToolAllowed: options.isToolAllowed,
        requestApproval: options.requestApproval,
        toolCallId: call.id,
        runChat: chat,
        fileMap: state.fileMap,
        ...toolRuntimeOptions(toolContext, onChunk)
      }

      const approvalStartedAt = Date.now()
      const approval = await requestToolApproval(toolName, call.function.arguments, runtime)
      const approvalMs = Date.now() - approvalStartedAt
      // 审批等待属于用户交互时间，不计入任务截止时间
      if (approvalMs > 0) {
        state.deadline += approvalMs
        emitDeadline()
      }
      planned.push({ call, toolName, runtime, approval, approvalMs })
    }

    if (shouldStop()) return stopResult(result.content || '')

    const approved = planned.filter((entry) => entry.approval.approved)
    const planStepIndex = advancePlanStep(state)
    const planFailedBefore = state.toolFailed
    if (onChunk) {
      for (const entry of approved) {
        onChunk({
          kind: 'tool_start',
          id: entry.call.id,
          name: entry.toolName,
          arguments: entry.call.function.arguments
        })
      }
    }

    const toolTasks = approved.map((entry) => ({ name: entry.toolName, args: entry.approval.args, entry }))
    await runToolCalls(toolTasks, state.maxParallelTools, async (task) => {
      const entry = task.entry
      const startedAt = Date.now()
      let toolResult
      try {
        toolResult = await executeToolCall(entry.toolName, entry.call.function.arguments, entry.runtime)
      } catch (error) {
        log.error(`工具 ${entry.toolName} 执行异常:`, error)
        toolResult = { success: false, error: error?.message || String(error) }
      }

      entry.toolResult = toolResult
      if (entry.toolName === 'file-ops') syncFileMap(state.fileMap, toolResult)
      entry.duration = Date.now() - startedAt
      entry.reflection = reflectOnToolResult(entry.toolName, toolResult)
      entry.budgeted =
        entry.toolName === 'result-read'
          ? { content: stringifyToolResult(toolResult), truncated: false, resultId: '' }
          : await budgetToolResult(toolResult, entry.call.id, options.toolResults, {
              tool: entry.toolName,
              conversationId: options.conversationId
            })
      entry.untrusted = isUntrustedTool(entry.toolName)
      entry.injection = detectPromptInjection(entry.budgeted.content)
      if (entry.injection && !entry.reflection) {
        entry.reflection = buildInjectionReflection(entry.toolName, entry.injection)
      }

      if (onChunk) {
        onChunk({
          kind: 'tool_end',
          id: entry.call.id,
          name: entry.toolName,
          success: Boolean(toolResult.success),
          denied: false,
          duration: entry.duration,
          result: summarizeToolResult(toolResult),
          truncated: Boolean(entry.budgeted.truncated),
          resultId: entry.budgeted.resultId || '',
          metadata: toolResult?.metadata || null,
          untrusted: entry.untrusted,
          injectionSuspected: Boolean(entry.injection)
        })
        if (entry.reflection) {
          onChunk({
            kind: 'reflection',
            id: entry.call.id,
            name: entry.toolName,
            status: entry.reflection.status,
            text: entry.reflection.text
          })
        }
      }
    })

    if (shouldStop()) return stopResult(result.content || '')

    for (const entry of planned) {
      const { call, toolName, approval, approvalMs } = entry

      if (!approval.approved) {
        entry.duration = 0
        entry.toolResult = { success: false, denied: true, error: approval.error }
        entry.reflection = reflectOnToolResult(toolName, entry.toolResult)
        entry.budgeted = await budgetToolResult(entry.toolResult, call.id, options.toolResults, {
          tool: toolName,
          conversationId: options.conversationId
        })
        if (onChunk) {
          onChunk({
            kind: 'tool_end',
            id: call.id,
            name: toolName,
            success: false,
            denied: true,
            duration: 0,
            result: summarizeToolResult(entry.toolResult),
            truncated: Boolean(entry.budgeted.truncated),
            resultId: entry.budgeted.resultId || '',
            metadata: null,
            untrusted: false,
            injectionSuspected: false
          })
          if (entry.reflection) {
            onChunk({
              kind: 'reflection',
              id: call.id,
              name: toolName,
              status: entry.reflection.status,
              text: entry.reflection.text
            })
          }
        }
      }

      const toolResult = entry.toolResult
      const reflection = entry.reflection
      const budgeted = entry.budgeted

      state.toolCalls += 1
      if (!state.toolNames.includes(toolName)) state.toolNames.push(toolName)
      if (toolResult?.denied) state.denied += 1
      if (toolResult?.success === false) {
        state.toolFailed += 1
      } else {
        state.toolSuccess += 1
      }
      if (reflection?.status === 'warning') state.emptyResults += 1
      if (entry.injection) state.injections += 1
      if (reflection) {
        state.reflections.push({ name: toolName, status: reflection.status, text: reflection.text })
      }

      const safeContent = wrapUntrustedContent(toolName, budgeted.content)
      const budgetedContent = reflection
        ? `${safeContent}\n\n[系统反思] ${reflection.text}。${reflection.suggestion}`
        : safeContent

      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        content: budgetedContent
      })

      if (typeof options.trace?.addStep === 'function') {
        options.trace.addStep({
          type: 'tool',
          tool: toolName,
          arguments: summarizeToolArgs(toolName, approval.args),
          risk: approval.policy?.level || 'read',
          approval: approval.approved ? (approval.remembered ? 'remembered' : 'allowed') : 'denied',
          approvalMs: approval.policy && needsApproval(approval.policy.level) ? approvalMs : 0,
          success: Boolean(toolResult?.success),
          denied: Boolean(toolResult?.denied),
          duration: entry.duration,
          truncated: Boolean(budgeted.truncated),
          resultId: budgeted.resultId || '',
          untrusted: Boolean(entry.untrusted),
          injectionSuspected: Boolean(entry.injection),
          injectionSnippet: entry.injection?.snippet || '',
          result: summarizeToolResult(toolResult)
        })
      }

      if (reflection && typeof options.trace?.addReflection === 'function') {
        options.trace.addReflection({
          name: toolName,
          status: reflection.status,
          text: reflection.text
        })
      }
    }

    // 仅因工具未加载而自动晋升的轮次不消耗预算，也不推进计划或触发进度评估
    const promotedOnly = approved.length > 0 && approved.every((entry) => entry.toolResult?.promoted)
    if (promotedOnly) {
      if (planStepIndex >= 0) {
        setPlanStepState(state, planStepIndex, 'pending')
        state.planCursor = planStepIndex
      }
    } else {
      completePlanStep(state, planStepIndex, state.toolFailed === planFailedBefore)

      if (planStepIndex >= 0 && !shouldStop()) {
        await reflectOnProgress({
          provider: active.provider,
          model: active.model,
          messages,
          state,
          entries: planned,
          onChunk,
          options: { ...options, price: priceFor(active.type, active.model, active.provider) }
        })
      }
    }

    return await chatStreamInternal(
      active.provider,
      messages,
      toolContext,
      { ...options, model: active.model, providerType: active.type },
      onChunk,
      state,
      promotedOnly ? iteration : iteration + 1
    )
  }

  return result
}

export { compressChatContext } from './contextCompress'

function resolveValidationProvider(providerType, apiKey, extraConfig: any = {}) {
  const config = getConfig()
  const baseUrls = config.ai.base_urls || {}
  const apiKeys = config.ai.keys || {}
  const rawKey = String(apiKey || '').trim()
  const storedKey = typeof apiKeys[providerType] === 'string' ? apiKeys[providerType].trim() : ''
  const resolvedKey = rawKey && !isSecretMask(rawKey) ? rawKey : storedKey || getProviderEnvApiKey(providerType)
  return createProvider(providerType, {
    ...extraConfig,
    apiKey: resolvedKey,
    groupId: extraConfig.groupId || apiKeys.minimax_group_id || '',
    endpointId: extraConfig.endpointId || (providerType === 'volcengine' ? apiKeys.volcengine_endpoint_id || '' : ''),
    baseUrl:
      extraConfig.baseUrl !== undefined
        ? extraConfig.baseUrl
        : typeof baseUrls[providerType] === 'string'
          ? baseUrls[providerType]
          : ''
  })
}

export async function validateApiKey(providerType, apiKey, extraConfig: any = {}) {
  log.debug(`[validateApiKey] provider=${providerType}`)
  const provider = resolveValidationProvider(providerType, apiKey, extraConfig)

  if (!provider) {
    log.warn(`未知的 Provider: ${providerType}`)
    return { valid: false, status: 0, error: '未知的服务商' }
  }

  const result = await provider.validateApiKey()
  log.debug(`[validateApiKey] result=${JSON.stringify(result)}`)
  return result
}

export async function testModelConnection(providerType, model, apiKey, extraConfig: any = {}) {
  log.debug(`[testModelConnection] provider=${providerType} model=${model}`)
  const provider = resolveValidationProvider(providerType, apiKey, extraConfig)
  if (!provider) {
    log.warn(`未知的 Provider: ${providerType}`)
    return { valid: false, status: 0, error: '未知的服务商' }
  }
  return await provider.testModelConnection(model)
}

export async function getSystemPromptPreview({ toolsEnabled = true, workspacePath = '' } = {}) {
  const tools = toolsEnabled ? await getAllToolDefinitions() : []
  const memoryBlock = await buildMemoryPrompt(workspacePath, toolsEnabled, '')
  const behavior = getAiBehavior()
  const repoMap = toolsEnabled ? await buildRepoMap(workspacePath) : ''
  const prompt = buildSystemPrompt(toolsEnabled, '', tools, workspacePath, memoryBlock, behavior.persona, repoMap)
  return { success: true, prompt }
}

export async function getProviderModels(providerType, options: any = {}) {
  const config = getConfig()
  const apiKeys = config.ai.keys || {}
  const localModels = resolveProviderModels(providerType, config.ai.models)
  const defaultModel = resolveProviderDefaultModel(providerType, config.ai.models)

  if (options.defaults) {
    const models = getDefaultProviderModels(providerType)
    return { success: true, models, defaultModel: models[0]?.id || '', source: 'builtin', error: null }
  }

  if (!options.refresh) {
    return { success: true, models: localModels, defaultModel, source: 'config', error: null }
  }

  const endpointId = providerType === 'volcengine' ? apiKeys.volcengine_endpoint_id || '' : ''
  const baseUrls = config.ai.base_urls || {}
  const storedKey = typeof apiKeys[providerType] === 'string' ? apiKeys[providerType].trim() : ''
  const requestedKey = String(options.apiKey || '').trim()
  const result = await fetchProviderModels(providerType, {
    apiKey:
      requestedKey && !isSecretMask(requestedKey) ? requestedKey : storedKey || getProviderEnvApiKey(providerType),
    baseUrl:
      options.baseUrl !== undefined
        ? options.baseUrl
        : typeof baseUrls[providerType] === 'string'
          ? baseUrls[providerType]
          : '',
    groupId: apiKeys.minimax_group_id || '',
    endpointId,
    timeout: config.ai.timeout ? config.ai.timeout * 1000 : 60000,
    connectionTimeout: config.ai.connection_timeout ? config.ai.connection_timeout * 1000 : 10000
  })

  if (!result.success) {
    return { success: false, models: localModels, defaultModel, source: 'config', error: result.error }
  }

  const nextDefault = result.models.some((model) => model.id === defaultModel)
    ? defaultModel
    : result.models[0]?.id || ''

  return { success: true, models: result.models, defaultModel: nextDefault, source: 'remote', error: null }
}

export function getAiProviderCatalog() {
  return getAvailableProviders(getConfig())
}

export { PROVIDER_TYPES, PROVIDER_INFO }
