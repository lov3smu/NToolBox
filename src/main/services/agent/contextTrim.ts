// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { estimateMessagesTokens, estimateTextTokens } from '../ai/tokens'

const DEFAULT_TRIGGER_RATIO = 0.85
const DEFAULT_TARGET_RATIO = 0.7
const DEFAULT_KEEP_RECENT_TOOL_MESSAGES = 6
const MIN_STUB_SOURCE_CHARS = 240
const OMIT_NOTE = '较早的工具结果已省略以节省上下文，如需查看请用 result-read 重新读取'

function clampRatio(value, fallback) {
  const ratio = Number(value)
  if (!Number.isFinite(ratio)) return fallback
  return Math.min(0.95, Math.max(0.5, ratio))
}

function extractResultId(content) {
  const match = /"result_?[iI]d"\s*:\s*"([A-Za-z0-9_-]{1,180})"/.exec(content)
  return match ? match[1] : ''
}

function extractError(content) {
  const match = /"error"\s*:\s*"((?:[^"\\]|\\.){1,300})"/.exec(content)
  if (!match) return ''
  try {
    return JSON.parse(`"${match[1]}"`)
  } catch {
    return match[1]
  }
}

export function buildOmittedToolStub(content) {
  const stub = { omitted: true, truncated: true, note: OMIT_NOTE }
  const resultId = extractResultId(content)
  if (resultId) stub.result_id = resultId
  const error = extractError(content)
  if (error) stub.error = error
  return JSON.stringify(stub)
}

export function trimToolMessagesForBudget(messages, options: any = {}) {
  const contextWindow = Math.floor(Number(options.contextWindow) || 0)
  if (!Array.isArray(messages) || messages.length === 0 || contextWindow <= 0) {
    return { trimmed: 0, beforeTokens: 0, afterTokens: 0, contextWindow }
  }

  const toolsTokens = Math.max(0, Number(options.toolsTokens) || 0)
  const triggerRatio = clampRatio(options.triggerRatio, DEFAULT_TRIGGER_RATIO)
  const targetRatio = Math.min(triggerRatio - 0.01, clampRatio(options.targetRatio, DEFAULT_TARGET_RATIO))
  const keepRecent = Math.max(
    1,
    Math.min(20, Math.floor(Number(options.keepRecentToolMessages) || DEFAULT_KEEP_RECENT_TOOL_MESSAGES))
  )

  const beforeTokens = estimateMessagesTokens(messages) + toolsTokens
  if (beforeTokens < contextWindow * triggerRatio) {
    return { trimmed: 0, beforeTokens, afterTokens: beforeTokens, contextWindow }
  }

  const toolIndexes: any[] = []
  messages.forEach((message, index) => {
    if (message?.role === 'tool') toolIndexes.push(index)
  })
  const candidates = toolIndexes.slice(0, Math.max(0, toolIndexes.length - keepRecent))
  const target = contextWindow * targetRatio
  let total = beforeTokens
  let trimmed = 0

  for (const index of candidates) {
    if (total <= target) break
    const message = messages[index]
    const content = typeof message.content === 'string' ? message.content : ''
    if (!content || content.length <= MIN_STUB_SOURCE_CHARS) continue
    const stub = buildOmittedToolStub(content)
    const saved = estimateTextTokens(content) - estimateTextTokens(stub)
    if (saved <= 0) continue
    messages[index] = { ...message, content: stub }
    total -= saved
    trimmed += 1
  }

  return { trimmed, beforeTokens, afterTokens: total, contextWindow }
}
