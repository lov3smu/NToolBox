const ROLE_LABELS = {
  user: '用户',
  assistant: '助手',
  tool: '工具',
  system: '系统'
}

const STATUS_LABELS = {
  success: '完成',
  error: '失败',
  denied: '已拒绝',
  running: '执行中'
}

const TARGET_KEYS = ['path', 'file', 'file_path', 'url', 'query', 'sql', 'command', 'pattern', 'name']

function pad(value) {
  return String(value).padStart(2, '0')
}

function formatTimestamp(value) {
  const date = new Date(Number(value) || Date.now())
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}`
}

function normalizeContent(value) {
  if (typeof value === 'string') return value.trim()
  if (!Array.isArray(value)) return ''
  const parts: any[] = []
  for (const part of value) {
    if (typeof part === 'string') parts.push(part)
    else if (part && typeof part === 'object' && typeof part.text === 'string') parts.push(part.text)
  }
  return parts.join('\n').trim()
}

function describeToolTarget(step) {
  const raw = String(step?.arguments || '').trim()
  if (!raw) return ''
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object') {
      for (const key of TARGET_KEYS) {
        if (typeof parsed[key] === 'string' && parsed[key].trim()) return parsed[key].trim().slice(0, 160)
      }
    }
  } catch {
    // 非 JSON 参数按原文描述
  }
  return raw.replace(/\s+/g, ' ').slice(0, 160)
}

export function collectKnowledgeCitations(message) {
  const citations: any[] = []
  const seen = new Set()
  const steps = Array.isArray(message?.steps) ? message.steps : []
  for (const step of steps) {
    const list = Array.isArray(step?.metadata?.citations) ? step.metadata.citations : []
    for (const item of list) {
      if (!item || typeof item !== 'object' || typeof item.path !== 'string' || !item.path) continue
      const key = item.id || `${item.path}:${item.line || 1}`
      if (seen.has(key)) continue
      seen.add(key)
      citations.push({
        id: key,
        path: item.path,
        label: String(item.label || ''),
        sourceLabel: String(item.sourceLabel || ''),
        line: Math.max(1, Number(item.line) || 1),
        excerpt: String(item.excerpt || ''),
        score: Number(item.score) || 0
      })
    }
  }
  return citations
}

export function collectMessageCitations(message) {
  const citations: any[] = []
  const seen = new Set()
  const steps = Array.isArray(message?.steps) ? message.steps : []
  for (const step of steps) {
    const tool = String(step?.name || '').trim()
    if (!tool) continue
    const target = describeToolTarget(step)
    const key = `${tool}|${target}`
    if (seen.has(key)) continue
    seen.add(key)
    citations.push({ tool, status: step?.status || '', target })
  }
  if (!citations.length && Array.isArray(message?.summary?.tools)) {
    for (const name of message.summary.tools) {
      const tool = String(name || '').trim()
      if (!tool || seen.has(tool)) continue
      seen.add(tool)
      citations.push({ tool, status: '', target: '' })
    }
  }
  return citations
}

export function buildSessionMarkdown(session, options: any = {}) {
  const source = session && typeof session === 'object' ? session : {}
  const messages = Array.isArray(source.messages) ? source.messages : []
  const title = String(source.title || '').trim() || '新会话'
  const lines = [`# ${title}`, '']

  if (source.workspace) lines.push(`- 工作区：\`${source.workspace}\``)
  if (source.provider || source.model) {
    lines.push(`- 模型：${[source.provider, source.model].filter(Boolean).join(' / ')}`)
  }
  lines.push(`- 消息数：${messages.length}`)
  lines.push(`- 导出时间：${formatTimestamp(options.exportedAt)}`)
  lines.push('')

  let turn = 0
  for (const message of messages) {
    if (!message || typeof message !== 'object') continue
    const role = message.role === 'user' || message.role === 'assistant' ? message.role : 'tool'
    if (role === 'user') turn += 1
    const content = normalizeContent(message.content)
    const citations = role === 'assistant' ? collectMessageCitations(message) : []
    const knowledgeCitations = role === 'assistant' ? collectKnowledgeCitations(message) : []
    if (!content && !citations.length && !knowledgeCitations.length) continue

    const time = Number(message.createdAt) ? ` · ${formatTimestamp(message.createdAt)}` : ''
    const steer = message.steer ? '（补充指令）' : ''
    lines.push(`## ${ROLE_LABELS[role] || role}${role === 'user' ? ` ${turn}` : ''}${steer}${time}`, '')
    if (content) lines.push(content, '')
    if (message.paused) lines.push('> 该轮回复被用户暂停，结果可能不完整。', '')
    else if (message.stopped) lines.push('> 该轮回复已停止。', '')

    if (citations.length) {
      lines.push('> 引用来源：')
      for (const citation of citations) {
        const status = STATUS_LABELS[citation.status] ? `（${STATUS_LABELS[citation.status]}）` : ''
        const target = citation.target ? `：${citation.target}` : ''
        lines.push(`> - \`${citation.tool}\`${status}${target}`)
      }
      lines.push('')
    }
    if (knowledgeCitations.length) {
      lines.push('> 知识库引用：')
      for (const citation of knowledgeCitations) {
        const source = citation.sourceLabel ? `（${citation.sourceLabel}）` : ''
        const excerpt = citation.excerpt ? `：${citation.excerpt}` : ''
        lines.push(`> - \`${citation.path}\` 第 ${citation.line} 行${source}${excerpt}`)
      }
      lines.push('')
    }
  }
  return lines.join('\n').trimEnd() + '\n'
}
