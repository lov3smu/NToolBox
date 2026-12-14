import { log } from '../../utils'
import { getConfig } from '../config'
import { normalizeUsage } from '../ai/tokens'
import { addMemory, getMemoryOverview } from './memory'
import { extractLastUserText } from './prompts'
import { runChatWithFallback } from './chatModelRuntime'

const MEMORY_EXTRACT_PROMPT = `你是长期记忆整理器。阅读一轮用户与助手的对话，只提取值得长期复用的内容：
1. 用户明确表达、可长期沿用的稳定偏好（语言、工具、代码风格、沟通习惯等），scope=global
2. 当前工作区项目的长期技术选型、架构、目录或协作约定，scope=project
不要提取：一次性任务与临时数据、命令输出、密码/密钥/令牌等敏感信息、助手未经用户确认的提议、通用知识问答。
与“已有记忆”重复或等价的条目跳过。
只输出 JSON 数组（最多 3 条），元素格式：{"scope":"global"|"project","content":"一句话中文描述","tags":["可选标签"]}
没有可提取内容时输出 []。不要输出 JSON 以外的任何内容。`

function parseMemoryCandidates(raw) {
  if (typeof raw !== 'string') return []
  const start = raw.indexOf('[')
  const end = raw.lastIndexOf(']')
  if (start < 0 || end <= start) return []
  try {
    const parsed = JSON.parse(raw.slice(start, end + 1))
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item) => item && typeof item === 'object')
  } catch {
    return []
  }
}

async function captureConversationMemory({ provider, providerType = '', model, messages, reply, workspacePath }) {
  let capturedUsage = null
  try {
    if (!provider || typeof provider.chat !== 'function') return null
    if (getConfig().memory?.auto_capture === false) return null
    const userText = extractLastUserText(messages).trim()
    const replyText = typeof reply === 'string' ? reply.trim() : ''
    if (userText.length < 4 || !replyText) return null

    const overview = await getMemoryOverview(workspacePath).catch(() => null)
    const existing = [...(overview?.global || []), ...(overview?.project || [])]
      .map((entry) =>
        String(entry?.content || '')
          .replace(/\s+/g, ' ')
          .slice(0, 120)
      )
      .filter(Boolean)
      .slice(0, 30)

    const input = [
      `工作区：${workspacePath || '未绑定（只能保存 global）'}`,
      existing.length ? `已有记忆：\n${existing.map((text) => `- ${text}`).join('\n')}` : '已有记忆：无',
      `对话：\n用户：${userText.slice(0, 3000)}\n助手：${replyText.slice(0, 3000)}`
    ].join('\n\n')

    const outcome = await runChatWithFallback({
      provider,
      providerType,
      model,
      messages: [
        { role: 'system', content: MEMORY_EXTRACT_PROMPT },
        { role: 'user', content: input }
      ],
      options: { max_tokens: 800, temperature: 0.2 }
    })
    const response = outcome?.result
    if (!response?.success) return null
    // 记忆抽取同样消耗 token，返回给调用方计入本轮用量
    capturedUsage = normalizeUsage(response.usage)

    for (const item of parseMemoryCandidates(response.content).slice(0, 3)) {
      const content = typeof item.content === 'string' ? item.content.trim() : ''
      if (content.length < 4 || content.length > 500) continue
      if (item.scope === 'project' && !workspacePath) continue
      const scope = item.scope === 'project' ? 'project' : 'global'
      const result = await addMemory({ scope, workspacePath, content, tags: item.tags, source: 'ai' })
      if (!result?.success) log.warn('自动记忆保存失败:', result?.error || '未知错误')
    }
  } catch (error) {
    log.warn('自动沉淀记忆失败:', error.message)
  }
  return capturedUsage
}

export { captureConversationMemory, MEMORY_EXTRACT_PROMPT, parseMemoryCandidates }
