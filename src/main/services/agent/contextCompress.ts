import { log } from '../../utils'
import { t } from '../i18n'
import { getConfig } from '../config'
import { getProvider } from '../ai/index'
import { estimateMessagesTokens, estimateTextTokens, normalizeUsage } from '../ai/tokens'
import { getProviderConfig, resolveScenarioRoute } from './providerRoutes'
import { normalizeAiLocalConfig, shouldUseLocalCompression } from '../../../shared/aiLocal'
import { runChatWithFallback } from './chatModelRuntime'

const COMPRESSION_DEFAULT_KEEP = 6
const COMPRESSION_MAX_SUMMARY_CHARS = 8000
const COMPRESSION_MAX_INPUT_CHARS = 30000
const COMPRESSION_MAX_MESSAGE_CHARS = 1400
const COMPRESSION_MAX_TOOL_RESULT_CHARS = 1600
const COMPRESSION_MAX_TOOL_ARG_CHARS = 400

const COMPRESSION_SYSTEM_PROMPT = `你是对话上下文压缩器。请把「已有摘要」与「待压缩的历史对话」合并成一份新的结构化摘要，供后续对话继续使用。
输出 Markdown，固定使用以下小节（没有内容的写“无”）：
## 目标与进展
## 已确认的事实与数据
## 关键参数
## 已完成的动作与结果
## 未解决问题与下一步
要求：
- 保留用户目标、约束与偏好、已确认的数据和结论、已执行的操作及结果、未完成的事项
- 关键参数必须保留：数据库连接名、库名、表名、字段、文件路径、配置项、ID、命令等
- 工具调用保留工具名与关键参数；工具结果只保留结论、关键数据与错误原因，不要复述大段原文
- 合并重复信息；已有摘要中被后续对话推翻、修正或已过时的内容要更新或删除，不要保留矛盾结论
- 不编造对话中不存在的结论或数据
- 只输出摘要正文，不要额外解释，控制在 800 字以内`

const SUMMARY_ROLE_LABELS = {
  system: '系统',
  user: '用户',
  assistant: '助手',
  tool: '工具结果'
}

function flattenMessageText(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .map((part) => {
      if (!part || typeof part !== 'object') return ''
      if (part.type === 'text') return part.text || ''
      if (part.type === 'image_url') return '[图片]'
      return ''
    })
    .filter(Boolean)
    .join('\n')
}

function clipForSummary(text, limit, headRatio = 0.75) {
  const value = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
  if (value.length <= limit) return value
  const head = Math.max(80, Math.floor(limit * headRatio))
  const tail = Math.max(0, limit - head - 1)
  return tail > 0 ? `${value.slice(0, head)}…${value.slice(-tail)}` : `${value.slice(0, limit)}…`
}

function formatToolCalls(toolCalls) {
  if (!Array.isArray(toolCalls) || toolCalls.length === 0) return ''
  const calls = toolCalls
    .map((call) => {
      const name = call?.function?.name || ''
      if (!name) return ''
      const args = clipForSummary(call?.function?.arguments || '', COMPRESSION_MAX_TOOL_ARG_CHARS, 0.8)
      return args ? `${name}(${args})` : name
    })
    .filter(Boolean)
  return calls.length > 0 ? `调用工具：${calls.join('; ')}` : ''
}

function formatMessageForSummary(message) {
  if (!message || typeof message !== 'object') return ''
  const label = SUMMARY_ROLE_LABELS[message.role] || message.role || '消息'
  const parts: any[] = []
  const text = flattenMessageText(message.content).trim()
  if (text) {
    const isTool = message.role === 'tool'
    const limit = isTool ? COMPRESSION_MAX_TOOL_RESULT_CHARS : COMPRESSION_MAX_MESSAGE_CHARS
    parts.push(clipForSummary(text, limit, isTool ? 0.55 : 0.75))
  }
  const calls = formatToolCalls(message.tool_calls)
  if (calls) parts.push(calls)
  if (parts.length === 0) return ''
  return `${label}：${parts.join(' ')}`
}

export function buildCompressionTranscript(messages, maxChars = COMPRESSION_MAX_INPUT_CHARS) {
  const lines: any[] = []
  let used = 0
  let omitted = 0
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const line = formatMessageForSummary(messages[index])
    if (!line) continue
    const cost = line.length + 1
    if (used + cost > maxChars) {
      omitted = index + 1
      break
    }
    lines.push(line)
    used += cost
  }
  lines.reverse()
  if (omitted > 0) {
    lines.unshift(`（更早的 ${omitted} 条消息因长度限制未纳入本次压缩，请结合已有摘要与最近对话）`)
  }
  return { transcript: lines.join('\n'), omitted }
}

// 压缩切分不能拆散 assistant(tool_calls) 与其后续 tool 结果，否则上下文会变成非法消息序列
export function splitMessagesForCompression(messages, keepRecent) {
  const list = Array.isArray(messages) ? messages : []
  const total = list.length
  if (total === 0) return { compressible: [], kept: [] }
  const keep = Math.max(1, Math.floor(Number(keepRecent) || 0) || COMPRESSION_DEFAULT_KEEP)
  let start = Math.max(0, total - keep)
  while (start > 0) {
    const message = list[start]
    if (message?.role === 'tool') {
      let owner = start - 1
      while (owner > 0 && list[owner]?.role === 'tool') owner -= 1
      if (
        owner >= 0 &&
        list[owner]?.role === 'assistant' &&
        Array.isArray(list[owner].tool_calls) &&
        list[owner].tool_calls.length > 0
      ) {
        start = owner
        continue
      }
    }
    if (message?.role === 'assistant' && start > 0 && list[start - 1]?.role === 'user') {
      start -= 1
      continue
    }
    break
  }
  return { compressible: list.slice(0, start), kept: list.slice(start) }
}

export const LOCAL_COMPRESSION_SECTIONS = Object.freeze([
  '目标与进展',
  '已确认的事实与数据',
  '关键参数',
  '已完成的动作与结果',
  '未解决问题与下一步'
])

const LOCAL_SUMMARY_ITEM_LIMIT = 220
const LOCAL_SUMMARY_SECTION_LIMIT = 1600
const LOCAL_SUMMARY_PATTERN =
  /(?:[A-Za-z]:\\[^\s，。;；,]+|\/[\w.@%+\-/]+|(?:[A-Za-z0-9_-]+\.){1,3}[A-Za-z0-9_-]+|\b[A-Z][A-Z0-9_]{2,}\b|`[^`\n]{1,80}`)/g
const LOCAL_SUMMARY_PENDING_PATTERN = /未完成|待办|下一步|TODO|失败|错误|阻塞|待确认/i

function clipPreservingLines(text, limit, headRatio = 0.85) {
  const value = String(text || '').trim()
  if (value.length <= limit) return value
  const head = Math.max(120, Math.floor(limit * headRatio))
  const tail = Math.max(0, limit - head - 1)
  return tail > 0 ? `${value.slice(0, head)}…${value.slice(-tail)}` : `${value.slice(0, limit)}…`
}

function splitPriorSummary(priorSummary) {
  const buckets: Record<string, any[]> = Object.fromEntries(LOCAL_COMPRESSION_SECTIONS.map((title) => [title, []]))
  const lines = String(priorSummary || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  if (!lines.length) return buckets
  let current = ''
  for (const line of lines) {
    const heading = line.match(/^#{1,6}\s+(.+)$/)
    if (heading) {
      const title = heading[1].trim()
      current =
        LOCAL_COMPRESSION_SECTIONS.find((item) => title === item || title.includes(item) || item.includes(title)) || ''
      if (!current) buckets[LOCAL_COMPRESSION_SECTIONS[0]].push(`- ${clipForSummary(title, LOCAL_SUMMARY_ITEM_LIMIT)}`)
      continue
    }
    const target = current || LOCAL_COMPRESSION_SECTIONS[0]
    buckets[target].push(`- ${clipForSummary(line.replace(/^[-*]\s+/, ''), LOCAL_SUMMARY_ITEM_LIMIT)}`)
  }
  return buckets
}

function extractLocalKeyParams(text) {
  const found: any[] = []
  const seen = new Set<any>()
  const source = String(text || '')
  const matches = source.match(LOCAL_SUMMARY_PATTERN) || []
  for (const raw of matches) {
    const value = raw.trim()
    if (value.length < 3) continue
    const key = value.replace(/^`|`$/g, '')
    if (!key || seen.has(key)) continue
    seen.add(key)
    found.push(key)
    if (found.length >= 30) break
  }
  return found
}

export function buildLocalCompressionSummary({
  priorSummary = '',
  transcript = '',
  maxChars = COMPRESSION_MAX_SUMMARY_CHARS
} = {}) {
  const buckets = splitPriorSummary(priorSummary)
  const userItems: any[] = []
  const assistantItems: any[] = []
  const actionItems: any[] = []
  const resultItems: any[] = []
  const pendingItems: any[] = []

  for (const rawLine of String(transcript || '').split('\n')) {
    const line = rawLine.trim()
    if (!line) continue
    const separator = line.indexOf('：')
    const label = separator > 0 ? line.slice(0, separator) : ''
    let body = separator > 0 ? line.slice(separator + 1).trim() : line
    if (!body) continue
    if (label === '用户') {
      userItems.push(`- ${clipForSummary(body, LOCAL_SUMMARY_ITEM_LIMIT)}`)
      continue
    }
    if (label === '工具结果') {
      resultItems.push(`- ${clipForSummary(body, LOCAL_SUMMARY_ITEM_LIMIT)}`)
      if (LOCAL_SUMMARY_PENDING_PATTERN.test(body)) {
        pendingItems.push(`- ${clipForSummary(body, LOCAL_SUMMARY_ITEM_LIMIT)}`)
      }
      continue
    }
    if (label === '助手') {
      const callIndex = body.indexOf('调用工具：')
      if (callIndex >= 0) {
        const calls = body.slice(callIndex)
        const text = body.slice(0, callIndex).trim()
        actionItems.push(`- ${clipForSummary(calls, LOCAL_SUMMARY_ITEM_LIMIT)}`)
        body = text
      }
      if (!body) continue
      assistantItems.push(`- ${clipForSummary(body, LOCAL_SUMMARY_ITEM_LIMIT)}`)
      if (LOCAL_SUMMARY_PENDING_PATTERN.test(body)) {
        pendingItems.push(`- ${clipForSummary(body, LOCAL_SUMMARY_ITEM_LIMIT)}`)
      }
      continue
    }
    userItems.push(`- ${clipForSummary(`${label ? `${label}：` : ''}${body}`, LOCAL_SUMMARY_ITEM_LIMIT)}`)
  }

  const pushTail = (target: any[], source: any[], limit: number) => {
    if (!source.length) return
    target.push(...source.slice(-limit))
  }

  pushTail(buckets[LOCAL_COMPRESSION_SECTIONS[0]], userItems, 6)
  pushTail(buckets[LOCAL_COMPRESSION_SECTIONS[1]], assistantItems, 8)
  const existingParams = new Set(
    buckets[LOCAL_COMPRESSION_SECTIONS[2]].map((line) => String(line).replace(/^-\s+/, '').replace(/^`|`$/g, ''))
  )
  let addedParams = 0
  for (const param of extractLocalKeyParams(`${priorSummary}\n${transcript}`)) {
    const key = clipForSummary(param, 120)
    if (existingParams.has(key) || existingParams.has(param)) continue
    existingParams.add(key)
    buckets[LOCAL_COMPRESSION_SECTIONS[2]].push(`- \`${key}\``)
    addedParams += 1
    if (addedParams >= 12) break
  }
  const actions = [...actionItems.slice(-10), ...resultItems.slice(-12)]
  buckets[LOCAL_COMPRESSION_SECTIONS[3]].push(...actions)
  pushTail(buckets[LOCAL_COMPRESSION_SECTIONS[4]], pendingItems, 8)

  const headingChars = LOCAL_COMPRESSION_SECTIONS.reduce((sum, title) => sum + title.length + 4, 0)
  const budget = Math.max(
    120,
    Math.min(LOCAL_SUMMARY_SECTION_LIMIT, Math.floor((maxChars - headingChars) / LOCAL_COMPRESSION_SECTIONS.length))
  )
  const sections = LOCAL_COMPRESSION_SECTIONS.map((title, index) => {
    const rawLines = buckets[title]
    // 章节较多时保留已有摘要头部与最新追加内容，避免只保留最早的条目
    const lines =
      rawLines.length > 14
        ? [...rawLines.slice(0, 4), `- …（省略 ${rawLines.length - 14} 条较早记录）`, ...rawLines.slice(-10)]
        : rawLines
    const isPending = index === LOCAL_COMPRESSION_SECTIONS.length - 1
    const body = lines.length ? clipPreservingLines(lines.join('\n'), budget, isPending ? 0.25 : 0.7) : '无'
    return `## ${title}\n${body}`
  })

  return clipPreservingLines(sections.join('\n\n'), maxChars, 0.65)
}

export async function compressChatContext(messages, options: any = {}) {
  if (!Array.isArray(messages) || messages.length === 0) {
    return { success: true, skipped: true, reason: 'empty', message: t('没有可压缩的对话内容'), error: null }
  }

  const rawKeep = Number(options.keepRecent)
  const keepRecent = Math.min(
    20,
    Math.max(2, Number.isFinite(rawKeep) ? Math.round(rawKeep) : COMPRESSION_DEFAULT_KEEP)
  )

  if (messages.length <= keepRecent + 1) {
    return {
      success: true,
      skipped: true,
      reason: 'few_messages',
      message: '历史消息较少，无需压缩',
      keptCount: messages.length,
      error: null
    }
  }

  const { compressible, kept } = splitMessagesForCompression(messages, keepRecent)
  if (compressible.length === 0) {
    return {
      success: true,
      skipped: true,
      reason: 'few_messages',
      message: '历史消息较少，无需压缩',
      keptCount: kept.length,
      error: null
    }
  }
  const priorSummary = typeof options.contextSummary === 'string' ? options.contextSummary.trim() : ''

  const { transcript, omitted } = buildCompressionTranscript(compressible)

  if (!transcript && !priorSummary) {
    return { success: true, skipped: true, reason: 'empty', message: t('没有可压缩的对话内容'), error: null }
  }

  const config = getConfig()
  const localConfig = normalizeAiLocalConfig(config.ai?.local)
  const { providerType, providerConfig } = getProviderConfig(options.provider)
  const compressionRoute = resolveScenarioRoute('compression')
  if (
    shouldUseLocalCompression({
      localConfig,
      providerType,
      scenarioProviderType: compressionRoute?.type || ''
    })
  ) {
    const summary = buildLocalCompressionSummary({ priorSummary, transcript })
    return {
      success: true,
      summary,
      compressedCount: compressible.length,
      keptCount: kept.length,
      omittedCount: omitted,
      beforeTokens: estimateTextTokens(priorSummary) + estimateMessagesTokens(compressible),
      afterTokens: estimateTextTokens(summary) + estimateMessagesTokens(kept),
      usage: null,
      local: true,
      error: null
    }
  }

  const provider = getProvider(providerType, providerConfig)
  if (!provider) {
    return { success: false, error: `未知的 AI Provider: ${providerType}` }
  }

  const validation = provider.validateConfig()
  if (!validation.valid) {
    return { success: false, error: `${provider.name} ${validation.error}，请在设置中配置` }
  }

  const userContent = [
    priorSummary ? `已有摘要：\n${priorSummary}` : '',
    `待压缩的历史对话：\n${transcript || '（无新增历史）'}`
  ]
    .filter(Boolean)
    .join('\n\n')

  const activeProvider = compressionRoute?.provider || provider
  const activeModel = compressionRoute?.model || options.model

  try {
    const outcome = await runChatWithFallback({
      provider: activeProvider,
      providerType: compressionRoute?.type || providerType,
      model: activeModel,
      messages: [
        { role: 'system', content: COMPRESSION_SYSTEM_PROMPT },
        { role: 'user', content: userContent }
      ],
      options: { max_tokens: 1500, temperature: 0.2 }
    })
    const result = outcome?.result

    if (!result?.success) {
      return { success: false, error: result?.error || '上下文压缩失败' }
    }

    const summary = String(result.content || '')
      .trim()
      .slice(0, COMPRESSION_MAX_SUMMARY_CHARS)
    if (!summary) {
      return { success: false, error: '上下文压缩返回为空' }
    }

    return {
      success: true,
      summary,
      compressedCount: compressible.length,
      keptCount: kept.length,
      omittedCount: omitted,
      beforeTokens: estimateTextTokens(priorSummary) + estimateMessagesTokens(compressible),
      afterTokens: estimateTextTokens(summary) + estimateMessagesTokens(kept),
      usage: normalizeUsage(result.usage),
      error: null
    }
  } catch (error) {
    log.warn('上下文压缩异常:', error.message)
    return { success: false, error: error.message }
  }
}
