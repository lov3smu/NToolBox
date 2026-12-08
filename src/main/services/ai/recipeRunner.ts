// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { RECIPE_LIMITS, normalizeRecipeSteps, recipeStepLabel, runRecipeSteps } from '../../../shared/recipes'
import { runOneShotAi } from './inline'

const AI_MAX_TOKENS = 4096
const AI_TEMPERATURE = 0.3

export async function runRecipeWithAi(steps, input, options: any = {}) {
  const rawSteps = Array.isArray(steps) ? steps : []
  const emptyPromptIndex = rawSteps.findIndex((step) => step?.type === 'ai' && !String(step.prompt || '').trim())
  if (emptyPromptIndex >= 0) {
    return { ok: false, error: 'empty-ai-prompt', stepIndex: emptyPromptIndex, steps: [], value: '' }
  }
  const list = normalizeRecipeSteps(rawSteps)
  if (!list.length) return { ok: false, error: 'unsupported-step', steps: [], value: '' }
  let value = typeof input === 'string' ? input.slice(0, RECIPE_LIMITS.textLength) : ''
  const trace: any[] = []
  for (let index = 0; index < list.length; index += 1) {
    const step = list[index]
    const label = recipeStepLabel(step)
    if (step.type === 'ai') {
      if (!step.prompt) {
        trace.push({ index, ok: false, label, error: 'empty-ai-prompt', value: '' })
        return { ok: false, error: 'empty-ai-prompt', stepIndex: index, steps: trace, value }
      }
      if (!value.trim()) {
        trace.push({ index, ok: false, label, error: 'empty-ai-input', value: '' })
        return { ok: false, error: 'empty-ai-input', stepIndex: index, steps: trace, value }
      }
      const result = await runOneShotAi({
        messages: [
          { role: 'system', content: step.prompt },
          { role: 'user', content: value }
        ],
        maxTokens: AI_MAX_TOKENS,
        temperature: AI_TEMPERATURE,
        shouldStop: options.shouldStop,
        source: options.source || 'recipe'
      })
      if (!result.success) {
        trace.push({ index, ok: false, label, error: 'ai-failed', errorText: result.error || '', value: '' })
        return {
          ok: false,
          error: 'ai-failed',
          errorText: result.error || '',
          stepIndex: index,
          steps: trace,
          value
        }
      }
      value = result.content
    } else {
      const result = runRecipeSteps([step], value)
      if (!result.ok) {
        trace.push({ index, ok: false, label, error: result.error, value: '' })
        return { ok: false, error: result.error, stepIndex: index, steps: trace, value }
      }
      value = result.value
    }
    trace.push({ index, ok: true, label, value })
  }
  return { ok: true, value, steps: trace }
}
