// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { log } from '../../utils'
import { normalizeAiUsageSource } from '../../../shared/costReport'
import { insertAiUsageEvent } from '../sqlite/aiUsageRepository'
import { recordUsageCost } from './budget'
import { normalizeUsage } from './tokens'

function shouldPersistEvents() {
  return !process.env.VITEST || Boolean(String(process.env.NTB_SQLITE_PATH || '').trim())
}

function toCount(value) {
  const count = Math.floor(Number(value))
  return Number.isFinite(count) && count > 0 ? count : 0
}

export async function recordAiUsage({
  source = 'inline',
  provider = '',
  model = '',
  sessionId = '',
  usage = null,
  costUSD = 0,
  calls
} = {}) {
  const amount = Math.max(0, Number(costUSD) || 0)
  const status = await recordUsageCost(amount)
  if (!shouldPersistEvents()) return status

  const normalized = normalizeUsage(usage)
  const promptTokens = toCount(usage?.prompt_tokens ?? normalized?.prompt_tokens)
  const completionTokens = toCount(usage?.completion_tokens ?? normalized?.completion_tokens)
  const totalTokens = toCount(usage?.total_tokens ?? normalized?.total_tokens) || promptTokens + completionTokens
  const callCount = calls === undefined ? toCount(usage?.calls) || 1 : toCount(calls)
  if (!callCount && !totalTokens && !amount) return status

  try {
    await insertAiUsageEvent({
      source: normalizeAiUsageSource(source),
      provider,
      model,
      sessionId,
      promptTokens,
      completionTokens,
      totalTokens,
      calls: callCount,
      costUSD: amount
    })
  } catch (error) {
    log.warn('写入 AI 用量记录失败:', error.message)
  }
  return status
}
