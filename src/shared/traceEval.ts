export const TRACE_EVAL_VERSION = 1

const TERMINATION_PENALTIES = {
  goal_reached: 0,
  cancelled: 15,
  max_steps: 20,
  timeout: 25,
  error: 35
}

const GRADE_THRESHOLDS = [
  { grade: 'A', min: 90 },
  { grade: 'B', min: 75 },
  { grade: 'C', min: 60 }
]

function toNumber(value) {
  const result = Number(value)
  return Number.isFinite(result) ? result : 0
}

function stepSignature(step) {
  const tool = String(step?.tool || 'unknown')
  const args = typeof step?.arguments === 'string' ? step.arguments : JSON.stringify(step?.arguments || '')
  return `${tool}|${args.slice(0, 240)}`
}

function planStateOf(step) {
  if (!step || typeof step !== 'object') return 'pending'
  return String(step.state || 'pending')
}

function gradeFor(score) {
  for (const item of GRADE_THRESHOLDS) {
    if (score >= item.min) return item.grade
  }
  return 'D'
}

function addCheck(checks, id, level, value) {
  checks.push({ id, level, value })
}

export function evaluateRunTrace(trace) {
  if (!trace || typeof trace !== 'object' || Array.isArray(trace)) return { success: false }
  if (!Array.isArray(trace.steps)) return { success: false }

  const steps = trace.steps.filter((step) => step && typeof step === 'object')
  const toolSteps = steps.filter((step) => step.tool)
  const deniedSteps = steps.filter((step) => step.denied || step.approval === 'denied')
  const failedSteps = toolSteps.filter((step) => step.success === false && !step.denied && step.approval !== 'denied')
  const successSteps = toolSteps.filter((step) => step.success === true)
  const injectionSteps = toolSteps.filter((step) => step.injectionSuspected)
  const untrustedSteps = toolSteps.filter((step) => step.untrusted)
  const truncatedSteps = toolSteps.filter((step) => step.truncated)
  const warningReflections = (Array.isArray(trace.reflections) ? trace.reflections : []).filter(
    (item) => item && (item.status === 'warning' || item.status === 'error')
  )

  const grouped = new Map()
  for (const step of toolSteps) {
    const signature = stepSignature(step)
    const entry = grouped.get(signature) || { tool: String(step.tool || ''), count: 0 }
    entry.count += 1
    grouped.set(signature, entry)
  }
  const repeated = [...grouped.values()]
    .filter((item) => item.count >= 3)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)

  const planSteps = Array.isArray(trace.plan?.steps) ? trace.plan.steps : []
  const planStates = planSteps.map(planStateOf)
  const planDone = planStates.filter((state) => state === 'done' || state === 'completed').length
  const planFailed = planStates.filter((state) => state === 'failed').length
  const planPending = planStates.filter((state) => state === 'pending' || state === 'running').length

  const approvalWaitMs = toolSteps.reduce((sum, step) => sum + toNumber(step.approvalMs), 0)
  const allowedSteps = toolSteps.filter((step) => step.approval === 'allowed' || step.approval === 'remembered')
  const rememberedSteps = toolSteps.filter((step) => step.approval === 'remembered')

  const termination = String(trace.termination || trace.status || 'ended')
  const summaryText = typeof trace.summary?.summary === 'string' ? trace.summary.summary : ''
  const previewLength = typeof trace.contentPreview === 'string' ? trace.contentPreview.length : 0
  const hasOutput = Boolean(summaryText.trim() || previewLength)

  const prompts = toNumber(trace.usage?.prompt_tokens)
  const completions = toNumber(trace.usage?.completion_tokens)
  const totalTokens = toNumber(trace.usage?.total_tokens) || prompts + completions
  const calls = toNumber(trace.usage?.calls)
  const failureRate = toolSteps.length ? failedSteps.length / toolSteps.length : 0

  const startedAt = toNumber(trace.startedAt)
  const endedAt = toNumber(trace.endedAt)
  const durationMs = toNumber(trace.durationMs) || Math.max(0, endedAt - startedAt)

  const metrics = {
    id: String(trace.id || ''),
    goal: String(trace.plan?.goal || trace.goal || trace.summary?.goal || ''),
    termination,
    durationMs,
    steps: {
      total: steps.length,
      tools: toolSteps.length,
      success: successSteps.length,
      failed: failedSteps.length,
      denied: deniedSteps.length,
      failureRate
    },
    tools: {
      unique: new Set(toolSteps.map((step) => String(step.tool))).size,
      repeated
    },
    approvals: {
      allowed: allowedSteps.length,
      remembered: rememberedSteps.length,
      denied: deniedSteps.length,
      waitMs: approvalWaitMs
    },
    safety: {
      injections: injectionSteps.length,
      untrusted: untrustedSteps.length,
      truncated: truncatedSteps.length
    },
    reflections: {
      total: Array.isArray(trace.reflections) ? trace.reflections.length : 0,
      warnings: warningReflections.length
    },
    plan: {
      total: planSteps.length,
      done: planDone,
      pending: planPending,
      failed: planFailed
    },
    usage: {
      promptTokens: prompts,
      completionTokens: completions,
      totalTokens,
      calls
    },
    output: {
      hasSummary: Boolean(summaryText.trim()),
      previewChars: previewLength
    }
  }

  const checks: any[] = []
  const terminationLevel =
    termination === 'goal_reached'
      ? 'pass'
      : termination === 'error'
        ? 'error'
        : termination === 'running' || termination === 'ended'
          ? 'info'
          : 'warn'
  addCheck(checks, 'termination', terminationLevel, termination)

  if (!toolSteps.length) addCheck(checks, 'tools', 'info', 0)
  else if (failedSteps.length) addCheck(checks, 'tools', failureRate >= 0.34 ? 'error' : 'warn', failureRate)
  else addCheck(checks, 'tools', 'pass', 0)

  addCheck(checks, 'approvals', deniedSteps.length ? 'info' : 'pass', metrics.approvals)

  if (toolSteps.length) {
    addCheck(checks, 'loop', repeated.length ? 'warn' : 'pass', repeated)
    addCheck(checks, 'injection', injectionSteps.length ? 'error' : 'pass', injectionSteps.length)
  }

  if (planSteps.length) {
    const allDone = planDone === planSteps.length
    addCheck(
      checks,
      'plan',
      allDone ? 'pass' : planFailed ? 'error' : termination === 'goal_reached' ? 'warn' : 'info',
      metrics.plan
    )
  } else {
    addCheck(checks, 'plan', 'info', metrics.plan)
  }

  addCheck(checks, 'output', hasOutput ? 'pass' : termination === 'goal_reached' ? 'warn' : 'info', metrics.output)

  let score = 100
  score -= TERMINATION_PENALTIES[termination] ?? 20
  score -= Math.min(30, failedSteps.length * 10)
  score -= Math.min(30, injectionSteps.length * 15)
  score -= Math.min(20, repeated.length * 10)
  score -= Math.min(9, warningReflections.length * 3)
  if (termination === 'goal_reached' && !hasOutput) score -= 5
  if (termination === 'goal_reached' && planPending > 0) score -= 5
  score = Math.max(0, Math.min(100, Math.round(score)))

  return {
    success: true,
    evaluation: {
      version: TRACE_EVAL_VERSION,
      score,
      grade: gradeFor(score),
      metrics,
      checks
    }
  }
}
