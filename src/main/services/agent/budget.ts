const MIN_PLAN_BUDGET = 6
const STEPS_PER_ITERATION = 1
const PLAN_OVERHEAD = 4
// 有计划的复杂任务至少保留配置上限的这个比例，避免步数少反而没有重试空间
const BASELINE_BUDGET_RATIO = 0.7

export function computeIterationBudget(plan, configured) {
  const cap = Number.isFinite(configured) && configured > 0 ? Math.floor(configured) : 20
  const steps = Array.isArray(plan?.steps) ? plan.steps.length : 0
  if (!steps) return cap
  const planned = steps * STEPS_PER_ITERATION + PLAN_OVERHEAD
  const baseline = Math.ceil(cap * BASELINE_BUDGET_RATIO)
  return Math.min(cap, Math.max(MIN_PLAN_BUDGET, baseline, planned))
}

export function collectRemainingSteps(plan) {
  if (!Array.isArray(plan?.steps)) return []
  return plan.steps
    .filter((step) => {
      if (!step || typeof step !== 'object') return false
      return step.state !== 'done'
    })
    .map((step) => String(step.text || '').trim())
    .filter(Boolean)
}
