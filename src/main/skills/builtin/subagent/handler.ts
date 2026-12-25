import { t } from '../../../services/i18n.js'

const TOOL_DOMAINS = {
  web: ['web-fetch'],
  knowledge: ['knowledge-search'],
  database: ['db-query', 'db-schema'],
  utility: ['result-read', 'timestamp', 'toolbox']
} as const
type ToolDomain = keyof typeof TOOL_DOMAINS
const DOMAIN_NAMES = Object.keys(TOOL_DOMAINS) as ToolDomain[]
const ALL_READ_ONLY_TOOLS = new Set<string>(Object.values(TOOL_DOMAINS).flat())

const MAX_TASKS = 8
const MAX_TASK_LENGTH = 4000
const MAX_CONTEXT_LENGTH = 4000
const MAX_OUTPUT_LENGTH = 16000
const MAX_SUBTASK_OUTPUT = 6000
const DEFAULT_CONCURRENCY = 3
const MAX_CONCURRENCY = 4
const DEFAULT_TIMEOUT_SECONDS = 120
const MIN_TIMEOUT_SECONDS = 5
const MAX_TIMEOUT_SECONDS = 300
const DEFAULT_TOKEN_BUDGET = 30000
const MIN_TOKEN_BUDGET = 1000
const MAX_TOKEN_BUDGET = 200000

function clampInt(value, fallback, min, max) {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, Math.floor(num)))
}

function resolveDomains(raw) {
  if (raw === undefined || raw === null) return { ok: true, domains: [...DOMAIN_NAMES] }
  if (!Array.isArray(raw)) return { ok: false, error: 'tool_domains 必须是字符串数组' }
  const domains: ToolDomain[] = []
  for (const item of raw) {
    if (typeof item !== 'string' || !DOMAIN_NAMES.includes(item as ToolDomain)) {
      return { ok: false, error: `不支持的子代理工具域：${String(item)}` }
    }
    if (!domains.includes(item as ToolDomain)) domains.push(item as ToolDomain)
  }
  return { ok: true, domains: domains.length ? domains : [...DOMAIN_NAMES] }
}

function selectTools(context, domains: ToolDomain[]) {
  if (typeof context.listToolDefinitions !== 'function') return []
  const allowed = new Set<string>(domains.flatMap((domain) => TOOL_DOMAINS[domain] as readonly string[]))
  return context.listToolDefinitions().filter((tool) => {
    const name = tool?.function?.name
    return Boolean(name) && ALL_READ_ONLY_TOOLS.has(name) && allowed.has(name)
  })
}

function buildPrompt(task, context, meta: any = {}) {
  const lines = [
    '你是受限的只读子代理，只负责完成下面这一个子任务；完成后立即给出结论，不要继续扩展任务范围。',
    `子任务${meta.index !== undefined ? `（${meta.index + 1}/${meta.total}）` : ''}：${task}`
  ]
  if (context) lines.push(`补充背景：${context}`)
  if (meta.domains?.length) lines.push(`可用工具域：${meta.domains.join('、')}`)
  lines.push(
    '执行要求：',
    '- 你只能使用提供的只读工具获取事实，不得编造数据或路径；',
    '- 任何写操作、文件修改或命令执行都必须交回主 Agent，由主 Agent 走审批链路处理；',
    '- 最多进行少量必要的工具调用，拿到足够信息就停止；',
    '- 输出简洁的中文结论，列出关键发现，并注明依据来自哪个工具结果。'
  )
  return lines.join('\n')
}

function usageTotal(usage) {
  if (!usage || typeof usage !== 'object') return 0
  const value = Number(usage.total_tokens ?? usage.totalTokens ?? 0)
  if (Number.isFinite(value) && value > 0) return Math.round(value)
  const prompt = Number(usage.prompt_tokens ?? usage.promptTokens ?? 0)
  const completion = Number(usage.completion_tokens ?? usage.completionTokens ?? 0)
  return Math.max(
    0,
    Math.round((Number.isFinite(prompt) ? prompt : 0) + (Number.isFinite(completion) ? completion : 0))
  )
}

function normalizeTasks(params) {
  const list: string[] = []
  if (typeof params.task === 'string' && params.task.trim()) list.push(params.task.trim())
  if (Array.isArray(params.tasks)) {
    for (const entry of params.tasks) {
      if (typeof entry === 'string' && entry.trim()) list.push(entry.trim())
      else if (entry && typeof entry === 'object' && typeof entry.task === 'string' && entry.task.trim()) {
        list.push(entry.task.trim())
      }
    }
  }
  return list
}

export default async function handler(params, runtime: any = {}) {
  const rawTasks = normalizeTasks(params || {})
  if (!rawTasks.length) return { success: false, error: '缺少子任务描述' }
  if (rawTasks.length > MAX_TASKS) return { success: false, error: `子任务数量最多 ${MAX_TASKS} 个` }
  for (const task of rawTasks) {
    if (task.length > MAX_TASK_LENGTH) {
      return { success: false, error: `子任务描述过长（最多 ${MAX_TASK_LENGTH} 字）` }
    }
  }
  const domainResult = resolveDomains(params.tool_domains)
  if (!domainResult.ok) return { success: false, error: domainResult.error }
  const domains = domainResult.domains
  const extra = typeof params.context === 'string' ? params.context.trim().slice(0, MAX_CONTEXT_LENGTH) : ''
  const tools = selectTools(runtime, domains)
  if (tools.length === 0) return { success: false, error: t('当前没有可供子代理使用的只读工具') }
  if (typeof runtime.runChat !== 'function') return { success: false, error: t('子代理运行环境不可用') }

  const toolNames = tools.map((tool) => tool.function.name)
  const concurrency = clampInt(params.max_concurrency, DEFAULT_CONCURRENCY, 1, MAX_CONCURRENCY)
  const timeoutSeconds = clampInt(
    params.timeout_seconds,
    DEFAULT_TIMEOUT_SECONDS,
    MIN_TIMEOUT_SECONDS,
    MAX_TIMEOUT_SECONDS
  )
  const tokenBudget = clampInt(params.token_budget, DEFAULT_TOKEN_BUDGET, MIN_TOKEN_BUDGET, MAX_TOKEN_BUDGET)
  const runtimeDeadline = Number(runtime.deadline) > 0 ? Number(runtime.deadline) : 0
  const deadline = Date.now() + timeoutSeconds * 1000
  const effectiveDeadline = runtimeDeadline ? Math.min(runtimeDeadline, deadline) : deadline

  const state = {
    spentTokens: 0,
    budgetExhausted: false,
    stopRequested: false
  }
  const runtimeShouldStop = () => (typeof runtime.shouldStop === 'function' ? Boolean(runtime.shouldStop()) : false)
  const stopReason = () => {
    if (runtimeShouldStop()) return 'cancelled'
    if (state.budgetExhausted || state.spentTokens >= tokenBudget) return 'budget'
    if (Date.now() >= effectiveDeadline) return 'timeout'
    return ''
  }

  const config = runtime.config || {}
  const startedAt = Date.now()
  const subtasks: any[] = rawTasks.map((task, index) => ({
    id: `sub-${index + 1}`,
    task,
    status: 'pending',
    content: '',
    error: '',
    usage: null,
    durationMs: 0
  }))

  async function runOne(index) {
    const entry = subtasks[index]
    const reason = stopReason()
    if (reason) {
      finishSkipped(entry, reason)
      return
    }
    const taskStartedAt = Date.now()
    entry.status = 'running'
    const remainingMs = Math.max(1, effectiveDeadline - Date.now())
    try {
      const result = await runtime.runChat(
        [{ role: 'user', content: buildPrompt(entry.task, extra, { index, total: rawTasks.length, domains }) }],
        {
          provider: runtime.providerType || config.ai?.provider || undefined,
          model: runtime.model || undefined,
          workspacePath: runtime.workspacePath,
          tools,
          allowedTools: toolNames,
          toolsEnabled: true,
          maxIterations: 6,
          agentTimeout: remainingMs,
          shouldStop: () => Boolean(stopReason()),
          ...(typeof runtime.requestApproval === 'function' ? { requestApproval: runtime.requestApproval } : {}),
          ...(typeof runtime.approvalPolicy === 'string' ? { approvalPolicy: runtime.approvalPolicy } : {}),
          ...(typeof runtime.usageSource === 'string' ? { usageSource: runtime.usageSource } : {})
        }
      )
      const tokens = usageTotal(result?.usage)
      state.spentTokens += tokens
      if (state.spentTokens >= tokenBudget) state.budgetExhausted = true
      entry.usage = result?.usage || null
      const content = String(result?.content || '').trim()
      if (result?.success && content) {
        entry.status = 'success'
        entry.content = content.slice(0, MAX_SUBTASK_OUTPUT)
      } else if (result?.cancelled && stopReason()) {
        const reasonAfter = stopReason()
        entry.status = reasonAfter || 'cancelled'
        entry.error = result?.error || (entry.status === 'budget' ? '已达到 token 预算上限' : '子任务已停止')
        if (content) entry.content = content.slice(0, MAX_SUBTASK_OUTPUT)
      } else {
        const termination = result?.termination === 'timeout' || Date.now() >= effectiveDeadline ? 'timeout' : 'error'
        entry.status = termination
        entry.error = result?.error || (termination === 'timeout' ? '子任务执行超时' : '子代理执行失败')
        if (content) entry.content = content.slice(0, MAX_SUBTASK_OUTPUT)
      }
    } catch (error) {
      const reasonAfter = stopReason()
      entry.status = reasonAfter || 'error'
      entry.error = error?.message || String(error)
    } finally {
      entry.durationMs = Date.now() - taskStartedAt
    }
  }

  function finishSkipped(entry, reason) {
    entry.status = reason || 'cancelled'
    entry.error =
      reason === 'budget'
        ? '已达到 token 预算上限，未执行'
        : reason === 'timeout'
          ? '已达到截止时间，未执行'
          : '已取消，未执行'
    entry.durationMs = 0
  }

  let cursor = 0
  const workers = Array.from({ length: Math.min(concurrency, rawTasks.length) }, async () => {
    for (;;) {
      if (state.stopRequested) return
      const index = cursor
      cursor += 1
      if (index >= rawTasks.length) return
      await runOne(index)
    }
  })

  try {
    await Promise.all(workers)
  } finally {
    state.stopRequested = true
  }
  for (const entry of subtasks) {
    if (entry.status === 'pending') finishSkipped(entry, stopReason() || 'cancelled')
  }

  const succeeded = subtasks.filter((entry) => entry.status === 'success')
  const failed = subtasks.filter((entry) => entry.status !== 'success')
  const statusLabels = {
    success: '成功',
    error: '失败',
    timeout: '超时',
    budget: '预算不足',
    cancelled: '已取消',
    pending: '未执行'
  }
  let content: string
  if (subtasks.length === 1 && subtasks[0].status === 'success') {
    content = subtasks[0].content
  } else {
    const lines = [`共 ${subtasks.length} 个子任务：${succeeded.length} 成功，${failed.length} 未成功。`]
    if (state.spentTokens > 0) lines.push(`累计 token 用量：${state.spentTokens}/${tokenBudget}`)
    for (let index = 0; index < subtasks.length; index += 1) {
      const entry = subtasks[index]
      lines.push('')
      lines.push(`【子任务 ${index + 1}｜${statusLabels[entry.status] || entry.status}】${entry.task}`)
      if (entry.content) lines.push(entry.content)
      else if (entry.error) lines.push(`错误：${entry.error}`)
    }
    content = lines.join('\n').slice(0, MAX_OUTPUT_LENGTH)
  }

  const metadata = {
    action: 'subagent',
    tools: toolNames,
    domains,
    model: runtime.model || '',
    concurrency,
    timeoutSeconds,
    tokenBudget,
    totalTokens: state.spentTokens,
    durationMs: Date.now() - startedAt,
    subtasks: subtasks.map((entry) => ({
      id: entry.id,
      task: entry.task,
      status: entry.status,
      output: entry.content,
      error: entry.error,
      durationMs: entry.durationMs,
      usage: entry.usage
    }))
  }

  if (succeeded.length === 0) {
    const firstError = subtasks.find((entry) => entry.error)?.error || '子代理执行失败'
    return { success: false, error: firstError, content, metadata }
  }
  return { success: true, content, metadata }
}
