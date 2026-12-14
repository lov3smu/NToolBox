import { log } from '../../utils'
import { AI_AGENT_PLAN_STEPS_DEFAULT } from '../../../shared/aiBehavior'
import { buildContextSummaryBlock, extractLastUserText } from './prompts'
import { t } from '../i18n'
import { priceFor, recordUsage } from './chatUsage'
import { summarizeToolResult } from './chatTools'
import { runChatWithFallback } from './chatModelRuntime'

const PLANNER_MIN_INPUT_LENGTH = 8
const MAX_PROGRESS_ASSESSMENTS = 3
const MAX_PLAN_REVISIONS = 2
const ASSESSMENT_MAX_INPUT_CHARS = 6000

function buildPlannerSystemPrompt(maxSteps = AI_AGENT_PLAN_STEPS_DEFAULT) {
  return `你是任务规划器。根据用户最新请求和可用工具，判断任务复杂度并给出执行计划。
只输出一个 JSON 对象，不要输出任何解释或 Markdown 代码块：
{"complexity":"simple|complex","goal":"一句话描述任务目标","steps":["步骤1","步骤2"]}

规则：
- 闲聊、单次问答、无需工具的请求：complexity=simple，steps=[]
- 一次工具调用即可完成的请求：complexity=simple，steps=[]
- 需要多步工具调用、跨工具协作、或需要先查询再决策的请求：complexity=complex，steps 给出 2-${maxSteps} 个可执行步骤
- 每个步骤以动词开头，简短具体，不包含具体工具参数
- 计划只是内部参考，执行过程中可以调整`
}

const PROGRESS_ASSESSMENT_PROMPT = `你是执行进度检查器。根据用户目标、当前计划和最新工具结果，判断下一步该怎么走。
只输出一个 JSON 对象，不要输出任何解释或 Markdown 代码块：
{"verdict":"continue|replan|finish","note":"一句话说明判断依据","steps":["调整后的剩余步骤"]}

规则：
- 结果正常且当前计划仍然适用：verdict=continue，steps=[]
- 结果为空、失败、被拒绝、与目标不符，或需要改用其他工具/路径：verdict=replan，步骤只列尚未完成的剩余步骤，不要重复已完成步骤
- 计划已全部完成且结果足以回答用户：verdict=finish，steps=[]
- 不要编造工具结果；无法判断时返回 continue`

function sanitizePlanText(value, maxLength) {
  if (typeof value !== 'string') return ''
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLength)
}

function parsePlannerJson(content) {
  if (typeof content !== 'string' || !content.trim()) return null
  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const text = fenced ? fenced[1] : content
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
}

function normalizePlan(raw, maxSteps = AI_AGENT_PLAN_STEPS_DEFAULT) {
  if (!raw || typeof raw !== 'object') return null
  const steps = Array.isArray(raw.steps)
    ? raw.steps
        .map((step) => sanitizePlanText(typeof step === 'string' ? step : step?.title, 120))
        .filter(Boolean)
        .slice(0, maxSteps)
    : []
  if (steps.length === 0) return null
  return {
    complexity: raw.complexity === 'complex' ? 'complex' : 'simple',
    goal: sanitizePlanText(raw.goal, 160) || steps[0],
    steps: steps.map((text) => ({ text, state: 'pending' }))
  }
}

const PLAN_STEP_STATES = new Set(['pending', 'running', 'done', 'failed', 'skipped'])

function emitPlanUpdate(state) {
  if (!state?.plan) return
  const snapshot = {
    ...state.plan,
    steps: state.plan.steps.map((step) => ({ ...step }))
  }
  if (typeof state.onPlanChange === 'function') state.onPlanChange(snapshot)
}

function setPlanStepState(state, index, nextState) {
  if (!state?.plan || !Number.isInteger(index) || index < 0 || index >= state.plan.steps.length) return
  if (!PLAN_STEP_STATES.has(nextState)) return
  const step = state.plan.steps[index]
  if (step.state === nextState) return
  step.state = nextState
  emitPlanUpdate(state)
}

function advancePlanStep(state) {
  if (!state?.plan) return -1
  while (state.planCursor < state.plan.steps.length && state.plan.steps[state.planCursor].state !== 'pending') {
    state.planCursor += 1
  }
  if (state.planCursor >= state.plan.steps.length) return -1
  const index = state.planCursor
  setPlanStepState(state, index, 'running')
  return index
}

function completePlanStep(state, index, success) {
  if (!Number.isInteger(index) || index < 0) return
  setPlanStepState(state, index, success ? 'done' : 'failed')
  if (index >= state.planCursor) state.planCursor = index + 1
}

function settlePlan(state, termination) {
  if (!state?.plan) return
  const reached = termination === 'goal_reached'
  state.plan.steps.forEach((step, index) => {
    if (step.state === 'running') setPlanStepState(state, index, reached ? 'done' : 'failed')
  })
  // 暂停时保留 pending 步骤，续跑提示需要据此列出未完成项
  if (termination !== 'paused') {
    state.plan.steps.forEach((step, index) => {
      if (step.state === 'pending') setPlanStepState(state, index, 'skipped')
    })
  }
}

async function generatePlan(provider, messages, tools, options: any = {}) {
  const shouldStop = typeof options.shouldStop === 'function' ? options.shouldStop : () => false
  const text = extractLastUserText(messages)
  if (!text || text.trim().length < PLANNER_MIN_INPUT_LENGTH || shouldStop()) return null

  const toolList = (tools || [])
    .map((tool) => {
      const fn = tool?.function || tool
      const name = fn?.name
      if (!name) return ''
      const description = String(fn?.description || '')
        .split('\n')[0]
        .slice(0, 60)
      return `- ${name}${description ? `：${description}` : ''}`
    })
    .filter(Boolean)
    .join('\n')

  const summaryBlock = buildContextSummaryBlock(options.contextSummary)
  const plannerMessages = [
    { role: 'system', content: `${buildPlannerSystemPrompt(options.maxPlanSteps)}${summaryBlock}` },
    {
      role: 'user',
      content: `用户请求：${text.slice(0, 4000)}\n\n可用工具：\n${toolList || '（无）'}`
    }
  ]

  try {
    const outcome = await runChatWithFallback({
      provider,
      providerType: options.providerType,
      model: options.model,
      messages: plannerMessages,
      options: {
        max_tokens: 600,
        temperature: 0.2,
        conversationId: options.conversationId,
        shouldStop
      }
    })
    const planResult = outcome?.result

    if (!planResult?.success) {
      log.warn('生成执行计划失败:', planResult?.error)
      return null
    }
    if (shouldStop()) return null

    return {
      plan: normalizePlan(parsePlannerJson(planResult.content), options.maxPlanSteps),
      usage: planResult.usage,
      messages: plannerMessages,
      content: planResult.content
    }
  } catch (error) {
    log.warn('生成执行计划异常:', error.message)
    return null
  }
}

function summarizeAssessmentResult(entry) {
  const result = entry?.toolResult
  const status = result?.success === false ? '失败' : '成功'
  const detail = result?.error
    ? String(result.error).replace(/\s+/g, ' ').slice(0, 200)
    : summarizeToolResult(result).replace(/\s+/g, ' ').slice(0, 240)
  const reflection = entry?.reflection?.text ? `（反思：${entry.reflection.text}）` : ''
  return `- ${entry?.toolName || '工具'}：${status}${detail ? ` · ${detail}` : ''}${reflection}`
}

function appendPlanNote(messages, line) {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i]
    if (message?.role === 'tool' && typeof message.content === 'string') {
      message.content = `${message.content}\n\n${line}`
      return
    }
  }
  messages.push({ role: 'user', content: `[系统] ${line}` })
}

async function assessProgress(provider, model, messages, state, entries, options: any = {}) {
  if (!state?.plan || state.assessments >= MAX_PROGRESS_ASSESSMENTS) return null
  const shouldStop = typeof options.shouldStop === 'function' ? options.shouldStop : () => false
  if (shouldStop()) return null

  const hadProblem = entries.some((entry) => {
    const result = entry?.toolResult
    return !result || result.success === false || Boolean(entry?.reflection)
  })
  const planFinished = state.planCursor >= state.plan.steps.length
  if (!hadProblem && !planFinished) return null
  state.assessments += 1

  const planLines = state.plan.steps.map((step, index) => `${index + 1}. [${step.state}] ${step.text}`).join('\n')
  const resultLines = entries.map(summarizeAssessmentResult).join('\n')
  const userContent = [
    `用户目标：${state.plan.goal || extractLastUserText(messages)}`,
    `当前计划：\n${planLines}`,
    `最新工具结果：\n${resultLines || '（无）'}`
  ]
    .join('\n\n')
    .slice(0, ASSESSMENT_MAX_INPUT_CHARS)

  const promptMessages = [
    { role: 'system', content: PROGRESS_ASSESSMENT_PROMPT },
    { role: 'user', content: userContent }
  ]

  try {
    const outcome = await runChatWithFallback({
      provider,
      providerType: options.providerType,
      model,
      messages: promptMessages,
      options: {
        max_tokens: 400,
        temperature: 0.2,
        conversationId: options.conversationId,
        shouldStop
      }
    })
    const result = outcome?.result
    const activePrice = outcome?.active
      ? priceFor(outcome.active.type, outcome.active.model, outcome.active.provider)
      : options.price
    recordUsage(state, result?.usage, promptMessages, [], result, activePrice)
    if (!result?.success) return null
    return parsePlannerJson(result.content)
  } catch (error) {
    log.warn('进度评估异常:', error.message)
    return null
  }
}

function applyPlanRevision(state, rawSteps) {
  if (!state?.plan) return false
  const done = state.plan.steps.filter((step) => step.state === 'done' || step.state === 'failed')
  const texts = (Array.isArray(rawSteps) ? rawSteps : [])
    .map((step) => sanitizePlanText(typeof step === 'string' ? step : step?.title || step?.text, 120))
    .filter(Boolean)
    .slice(0, Math.max(0, state.planMaxSteps - done.length))
  if (texts.length === 0) return false

  state.plan.steps = [...done, ...texts.map((text) => ({ text, state: 'pending' }))]
  state.planCursor = done.length
  state.planRevisions += 1
  emitPlanUpdate(state)
  return true
}

async function reflectOnProgress({ provider, model, messages, state, entries, onChunk, options = {} }) {
  const parsed = await assessProgress(provider, model, messages, state, entries, options)
  if (!parsed) return
  const verdict = typeof parsed.verdict === 'string' ? parsed.verdict : 'continue'

  if (verdict === 'replan' && state.planRevisions < MAX_PLAN_REVISIONS) {
    if (!applyPlanRevision(state, parsed.steps)) return
    // 重规划说明任务比预想复杂，直接放开到配置上限，而不是继续受原计划步数约束
    state.maxIterations = Math.max(state.maxIterations, state.configuredMaxIterations)
    const note = sanitizePlanText(parsed.note, 160) || t('执行结果与计划不符，已调整剩余步骤')
    const text = t('已调整执行计划：{p0}', { p0: note })
    state.reflections.push({ name: 'plan', status: 'warning', text })
    if (onChunk) onChunk({ kind: 'reflection', name: 'plan', status: 'warning', text })
    if (typeof (options as any).trace?.addReflection === 'function') {
      ;(options as any).trace.addReflection({ name: 'plan', status: 'warning', text })
    }
    const remaining = state.plan.steps
      .filter((step) => step.state === 'pending')
      .map((step, index) => `${index + 1}. ${step.text}`)
    appendPlanNote(messages, `[计划更新] ${text}\n剩余步骤：\n${remaining.join('\n')}`)
    return
  }

  if (verdict === 'finish') {
    appendPlanNote(
      messages,
      '[进度检查] 计划步骤已全部完成：如果结果足以回答用户，请直接给出最终答复，不要再调用工具。'
    )
  }
}

export {
  advancePlanStep,
  completePlanStep,
  emitPlanUpdate,
  generatePlan,
  reflectOnProgress,
  settlePlan,
  setPlanStepState
}
