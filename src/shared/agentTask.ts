export const AGENT_TASK_STATUSES = ['draft', 'ready', 'running', 'completed', 'failed', 'cancelled']
export const AGENT_TASK_TEMPLATE_LIMITS = Object.freeze({ max: 20, nameLength: 80, goalLength: 2000 })
export const AGENT_TASK_HISTORY_LIMIT = 20

export function normalizeAgentTaskStatus(value) {
  return AGENT_TASK_STATUSES.includes(value) ? value : 'draft'
}

export function normalizeAgentTaskMeta(raw = {}) {
  const source: any = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const history = (Array.isArray(source.history) ? source.history : [])
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const goal = typeof item.goal === 'string' ? item.goal.trim().slice(0, AGENT_TASK_TEMPLATE_LIMITS.goalLength) : ''
      const status = AGENT_TASK_STATUSES.includes(item.status) ? item.status : ''
      const updatedAt = Number(item.updatedAt) || 0
      return goal || status ? { goal, status, updatedAt } : null
    })
    .filter(Boolean)
    .slice(-AGENT_TASK_HISTORY_LIMIT)
  return {
    goal: typeof source.goal === 'string' ? source.goal.trim().slice(0, AGENT_TASK_TEMPLATE_LIMITS.goalLength) : '',
    status: AGENT_TASK_STATUSES.includes(source.status) ? source.status : '',
    updatedAt: Number(source.updatedAt) || 0,
    history
  }
}

export function normalizeAgentTaskTemplates(raw = []) {
  const list = Array.isArray(raw) ? raw : []
  const seen = new Set()
  const result = []
  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const id = typeof item.id === 'string' ? item.id.trim().slice(0, 64) : ''
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, AGENT_TASK_TEMPLATE_LIMITS.nameLength) : ''
    const goal = typeof item.goal === 'string' ? item.goal.trim().slice(0, AGENT_TASK_TEMPLATE_LIMITS.goalLength) : ''
    if (!id || !name || !goal || seen.has(id)) continue
    seen.add(id)
    result.push({
      id,
      name,
      goal,
      status: AGENT_TASK_STATUSES.includes(item.status) ? item.status : 'draft',
      createdAt: Number(item.createdAt) || 0,
      updatedAt: Number(item.updatedAt) || 0
    })
    if (result.length >= AGENT_TASK_TEMPLATE_LIMITS.max) break
  }
  return result
}

// 团队资源导入时合并任务模板：只追加不覆盖，按 id / 名称去重，并遵守模板数量上限。
export function mergeAgentTaskTemplates(currentRaw = [], incomingRaw = [], now = Date.now()) {
  const current = normalizeAgentTaskTemplates(currentRaw)
  const incoming = normalizeAgentTaskTemplates(incomingRaw)
  const ids = new Set(current.map((task) => task.id))
  const names = new Set(current.map((task) => task.name.toLowerCase()))
  const templates = [...current]
  let imported = 0
  let skipped = 0
  for (const template of incoming) {
    const name = template.name.toLowerCase()
    if (ids.has(template.id) || names.has(name) || templates.length >= AGENT_TASK_TEMPLATE_LIMITS.max) {
      skipped += 1
      continue
    }
    templates.push({ ...template, status: 'draft', createdAt: now, updatedAt: now })
    ids.add(template.id)
    names.add(name)
    imported += 1
  }
  return { templates, imported, skipped }
}

function statusFromTermination(termination) {
  if (termination === 'goal_reached') return 'completed'
  if (termination === 'cancelled') return 'cancelled'
  if (termination === 'timeout' || termination === 'max_steps' || termination === 'error') return 'failed'
  return ''
}

// 任务视图只做投影：会话负责持久化，运行轨迹负责执行事实，消息负责产物。
export function deriveAgentTask({
  session = null,
  messages = [],
  running = false,
  trace = null,
  runTotal = 0,
  taskMeta = null
} = {}) {
  const list = Array.isArray(messages) ? messages : []
  const lastAssistant = [...list].reverse().find((message) => message?.role === 'assistant') || null
  const termination = trace?.termination || ''
  let status = 'draft'
  if (running) status = 'running'
  else if (statusFromTermination(termination)) status = statusFromTermination(termination)
  else if (lastAssistant) status = 'ready'

  const manual = normalizeAgentTaskMeta(taskMeta)
  if (!running && manual.status) status = manual.status

  const changedFiles = []
  const seen = new Set()
  for (const message of list) {
    for (const change of Array.isArray(message?.fileChanges) ? message.fileChanges : []) {
      const path = typeof change === 'string' ? change : String(change?.path || '')
      if (!path || seen.has(path)) continue
      seen.add(path)
      changedFiles.push(typeof change === 'string' ? { path } : change)
    }
  }

  const plan = trace?.plan && typeof trace.plan === 'object' ? trace.plan : null
  const steps = Array.isArray(plan?.steps) ? plan.steps : []
  const goal = String(manual.goal || plan?.goal || trace?.goal || trace?.summary?.goal || session?.title || '').trim()
  const lastMessageAt = Number(lastAssistant?.createdAt) || 0

  return {
    id: String(session?.id || ''),
    title: String(session?.title || '').trim(),
    goal,
    status,
    workspace: String(session?.workspace || trace?.meta?.workspacePath || ''),
    createdAt: Number(session?.createdAt) || 0,
    updatedAt: Number(session?.updatedAt) || lastMessageAt || 0,
    runTotal: Number(runTotal) || 0,
    lastRunId: String(trace?.id || ''),
    termination,
    steps: steps.map((step) => ({
      id: String(step?.id || ''),
      title: String(step?.title || step?.description || step?.text || ''),
      status: ['pending', 'running', 'done', 'failed', 'skipped'].includes(step?.status) ? step.status : 'pending'
    })),
    artifacts: changedFiles,
    lastRun: trace || null,
    lastAssistant
  }
}
