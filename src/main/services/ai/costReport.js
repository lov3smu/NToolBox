import { buildCostReport, buildUsageSourceReport, normalizeCostRange } from '../../../shared/costReport.js'
import { loadAiUsageEvents } from '../sqlite/aiUsageRepository.js'
import { loadChatSessionMetaRows } from '../sqlite/chatRepository.js'
import { getBudgetStatus } from './budget.js'

function roundCost(value) {
  return Math.round((Number(value) || 0) * 1000000) / 1000000
}

export async function getCostReport(options = {}) {
  const range = normalizeCostRange(options?.range)
  const days = range === 'all' ? 0 : Number(range)
  const since = days ? Date.now() - days * 86400000 : 0
  const sessions = await loadChatSessionMetaRows()
  const report = buildCostReport(sessions, { range })
  const events = await loadAiUsageEvents({ since })
  // 对话用量已由会话 meta 汇总，事件台账只补充其他入口，避免重复计费
  const external = buildUsageSourceReport(events, { range, excludeSources: ['chat'] })
  const total = {
    ...report.total,
    costUSD: roundCost(report.total.costUSD + external.total.costUSD),
    promptTokens: report.total.promptTokens + external.total.promptTokens,
    completionTokens: report.total.completionTokens + external.total.completionTokens,
    totalTokens: report.total.totalTokens + external.total.totalTokens,
    calls: report.total.calls + external.total.calls
  }
  const sources = [
    ...external.sources,
    {
      source: 'chat',
      events: report.total.sessions,
      calls: report.total.calls,
      promptTokens: report.total.promptTokens,
      completionTokens: report.total.completionTokens,
      totalTokens: report.total.totalTokens,
      costUSD: report.total.costUSD
    }
  ]
    .filter((item) => item.calls || item.totalTokens || item.costUSD)
    .sort((a, b) => b.costUSD - a.costUSD || b.totalTokens - a.totalTokens || a.source.localeCompare(b.source))
  const budget = await getBudgetStatus()
  return { success: true, ...report, total, sources, budget }
}
