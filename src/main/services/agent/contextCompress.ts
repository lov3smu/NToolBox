import { log } from '../../utils'
import { t } from '../i18n'
import { getProvider } from '../ai/index'
import { estimateMessagesTokens, estimateTextTokens, normalizeUsage } from '../ai/tokens'
import { getProviderConfig, resolveScenarioRoute } from './providerRoutes'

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
      omitted += 1
      continue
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

export async function compressChatContext(messages, options: any = {}) {
  const { providerType, providerConfig } = getProviderConfig(options.provider)
  const provider = getProvider(providerType, providerConfig)

  if (!provider) {
    return { success: false, error: `未知的 AI Provider: ${providerType}` }
  }

  const validation = provider.validateConfig()
  if (!validation.valid) {
    return { success: false, error: `${provider.name} ${validation.error}，请在设置中配置` }
  }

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

  const compressible = messages.slice(0, -keepRecent)
  const kept = messages.slice(-keepRecent)
  const priorSummary = typeof options.contextSummary === 'string' ? options.contextSummary.trim() : ''

  const { transcript, omitted } = buildCompressionTranscript(compressible)

  if (!transcript && !priorSummary) {
    return { success: true, skipped: true, reason: 'empty', message: t('没有可压缩的对话内容'), error: null }
  }

  const userContent = [
    priorSummary ? `已有摘要：\n${priorSummary}` : '',
    `待压缩的历史对话：\n${transcript || '（无新增历史）'}`
  ]
    .filter(Boolean)
    .join('\n\n')

  const compressionRoute = resolveScenarioRoute('compression')
  const activeProvider = compressionRoute?.provider || provider
  const activeModel = compressionRoute?.model || options.model

  try {
    const result = await activeProvider.chat(
      [
        { role: 'system', content: COMPRESSION_SYSTEM_PROMPT },
        { role: 'user', content: userContent }
      ],
      [],
      { model: activeModel, max_tokens: 1500, temperature: 0.2 }
    )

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
