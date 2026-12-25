export const TOOL_POLICY_OPTIONS = Object.freeze([
  { value: 'all', label: '写操作前询问', hint: '写入与破坏性操作都需要确认', icon: 'check-circle' },
  {
    value: 'high-risk',
    label: '仅高危操作询问',
    hint: '仅删除、移动等破坏性操作需要确认',
    icon: 'alert-triangle',
    tone: 'warning'
  },
  { value: 'auto', label: '自动执行', hint: '不打断，自动执行所有工具调用', icon: 'zap', tone: 'danger' }
])

export const TOOL_POLICIES = TOOL_POLICY_OPTIONS.map((option) => option.value)

export const SCENARIO_MODEL_KEYS = Object.freeze(['planner', 'compression', 'inline'])

export const DEFAULT_AI_PERSONA_MAX_CHARS = 4000

const LEGACY_TOOL_POLICIES = {
  ask: 'all',
  auto: 'auto'
}

export function normalizeToolPolicy(value = undefined, fallback = 'all') {
  const raw = typeof value === 'string' ? value.trim() : ''
  const aliased = LEGACY_TOOL_POLICIES[raw] || raw
  if (TOOL_POLICIES.includes(aliased)) return aliased
  return fallback
}

export function needsApprovalForPolicy(level, policy) {
  const mode = normalizeToolPolicy(policy)
  if (mode === 'auto') return false
  if (mode === 'high-risk') return level === 'destructive'
  return level === 'write' || level === 'destructive'
}

export const AI_TOOL_ALLOWLIST_MAX = 200

const LEGACY_TOOL_NAMES = Object.freeze({
  'dictionary-sql': 'sql-script',
  'function-group-sql': 'sql-script',
  'sql-config': 'sql-script',
  'json-format': 'toolbox',
  'yaml-validate': 'toolbox',
  'sql-optimize': '',
  'code-review': '',
  'code-generate': '',
  'api-design': '',
  'doc-generate': ''
})

function migrateToolName(name) {
  return Object.hasOwn(LEGACY_TOOL_NAMES, name) ? LEGACY_TOOL_NAMES[name] : name
}

export function normalizeToolAllowlist(value = undefined) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const result: any[] = []
  for (const item of value) {
    const raw = typeof item === 'string' ? item.trim() : ''
    if (!raw) continue
    const name = migrateToolName(raw)
    if (!name || seen.has(name)) continue
    seen.add(name)
    result.push(name)
    if (result.length >= AI_TOOL_ALLOWLIST_MAX) break
  }
  return result
}

export function isToolAllowedByList(allowlist, name) {
  const list = Array.isArray(allowlist) ? allowlist : []
  if (!list.length) return true
  return list.includes(name)
}

export const TOOL_LOADING_MODE_OPTIONS = Object.freeze([
  {
    value: 'core',
    label: '按需加载（默认）',
    hint: '只内置核心工具，其余工具与连接器按检索结果逐轮加载，减少上下文占用',
    icon: 'layers'
  },
  {
    value: 'all',
    label: '全部加载',
    hint: '每轮请求都携带全部工具定义，兼容性最好但占用更多上下文',
    icon: 'list'
  }
])

export const TOOL_LOADING_MODES = TOOL_LOADING_MODE_OPTIONS.map((option) => option.value)
export const TOOL_LOADING_DEFAULT = 'core'

// 按需加载模式下每轮都会携带的核心工具
export const CORE_TOOL_NAMES = Object.freeze([
  'db-connect',
  'db-query',
  'db-schema',
  'file-ops',
  'run-command',
  'memory',
  'result-read',
  'toolbox',
  'tool-search'
])

export function normalizeToolLoading(value = undefined, fallback = TOOL_LOADING_DEFAULT) {
  const raw = typeof value === 'string' ? value.trim() : ''
  return TOOL_LOADING_MODES.includes(raw) ? raw : fallback
}

export const MCP_GRANT_PATTERN = /^mcp:[^:]+:.+$/

export function normalizeMcpToolGrants(value = undefined) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const result: any[] = []
  for (const item of value) {
    const key = typeof item === 'string' ? item.trim() : ''
    if (!MCP_GRANT_PATTERN.test(key) || seen.has(key)) continue
    seen.add(key)
    result.push(key)
    if (result.length >= AI_TOOL_ALLOWLIST_MAX) break
  }
  return result
}

// 旧版不区分目标资源的粗粒度授权不再生效，必须重新按具体目标确认
const LEGACY_COARSE_TOOL_GRANTS = new Set([
  'db-query:execute',
  'redis:command',
  'http-request:send',
  'file-ops:write',
  'file-ops:append',
  'file-ops:edit',
  'file-ops:mkdir',
  'file-ops:copy',
  'file-ops:move',
  'file-ops:delete'
])

function isDangerousCoarseToolGrant(key) {
  if (LEGACY_COARSE_TOOL_GRANTS.has(key)) return true
  if (/^file-ops:(?:write|append|edit|mkdir|copy|move|delete)$/.test(key)) return true
  if (/^(?:db-query:execute|redis:command|http-request:send)$/.test(key)) return true
  return false
}

// run-command 不进入长期授权；非自动执行策略下始终逐次确认
export function normalizeToolGrants(value = undefined) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const result: any[] = []
  for (const item of value) {
    const key = typeof item === 'string' ? item.trim() : ''
    if (!key || key.length > 200 || key.startsWith('mcp:') || key.startsWith('run-command')) continue
    if (isDangerousCoarseToolGrant(key)) continue
    if (seen.has(key)) continue
    seen.add(key)
    result.push(key)
    if (result.length >= AI_TOOL_ALLOWLIST_MAX) break
  }
  return result
}

export function normalizeAiPersona(value = undefined) {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, DEFAULT_AI_PERSONA_MAX_CHARS)
}

export function normalizeAiTemperature(value = undefined) {
  if (value === null || value === undefined || value === '') return null
  const num = Number(value)
  if (!Number.isFinite(num)) return null
  const clamped = Math.min(2, Math.max(0, num))
  return Math.round(clamped * 100) / 100
}

export function parseScenarioModel(value) {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (!raw) return null
  const separator = raw.indexOf(':')
  if (separator <= 0 || separator === raw.length - 1) return null
  const provider = raw.slice(0, separator).trim()
  const model = raw.slice(separator + 1).trim()
  if (!provider || !model || /\s/.test(provider)) return null
  return { provider, model }
}

export function normalizeScenarioModels(raw = undefined) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const result: any = {}
  for (const key of SCENARIO_MODEL_KEYS) {
    const parsed = parseScenarioModel(source[key])
    result[key] = parsed ? `${parsed.provider}:${parsed.model}` : ''
  }
  return result
}

export const AI_RETRY_ATTEMPTS_OPTIONS = Object.freeze(
  [0, 1, 2, 3, 5].map((value) => ({
    value,
    label: value === 0 ? '不重试' : '{p0} 次',
    hint:
      value === 0
        ? '请求失败立即返回错误'
        : value === 2
          ? '默认值，适合偶发限流或网络抖动'
          : '失败后最多自动重试 {p0} 次'
  }))
)

export const AI_RETRY_ATTEMPTS_MIN = 0
export const AI_RETRY_ATTEMPTS_MAX = 5
export const AI_RETRY_ATTEMPTS_DEFAULT = 2

export const AI_RETRY_BASE_DELAY_OPTIONS = Object.freeze(
  [400, 800, 1600].map((value) => ({
    value,
    label: '{p0} ms',
    hint: '首次重试等待 {p0} ms，之后按指数递增'
  }))
)

export const AI_RETRY_BASE_DELAY_MIN = 200
export const AI_RETRY_BASE_DELAY_MAX = 5000
export const AI_RETRY_BASE_DELAY_DEFAULT = 800

export function normalizeAiRetryAttempts(value = undefined) {
  return clampInt(value, AI_RETRY_ATTEMPTS_MIN, AI_RETRY_ATTEMPTS_MAX, AI_RETRY_ATTEMPTS_DEFAULT)
}

export function normalizeAiRetryBaseDelay(value = undefined) {
  return clampInt(value, AI_RETRY_BASE_DELAY_MIN, AI_RETRY_BASE_DELAY_MAX, AI_RETRY_BASE_DELAY_DEFAULT)
}

export function normalizeAiRetryConfig(raw = undefined) {
  const source = raw && typeof raw === 'object' ? raw : {}
  return {
    attempts: normalizeAiRetryAttempts(source.attempts),
    baseDelayMs: normalizeAiRetryBaseDelay(source.base_delay_ms ?? source.baseDelayMs)
  }
}

export function normalizeAiUsageConfig(raw = undefined) {
  const source = raw && typeof raw === 'object' ? raw : {}
  return {
    show: source.show !== false
  }
}

export const AI_TIMEOUT_MIN = 10
export const AI_TIMEOUT_MAX = 600
export const AI_TIMEOUT_DEFAULT = 120

export const AI_TIMEOUT_OPTIONS = Object.freeze([
  { value: 30, label: '30 秒', hint: '适合响应较快的模型，超时会中断请求' },
  { value: 60, label: '60 秒', hint: '常规对话与工具调用的等待上限' },
  { value: 120, label: '120 秒（默认）', hint: '长回答或需要思考的模型' },
  { value: 300, label: '300 秒', hint: '超大上下文或慢速服务商' }
])

export const AI_COMPRESS_THRESHOLD_OPTIONS = Object.freeze([
  { value: 50, label: '50%', hint: '更早压缩，节省更多 token，历史细节保留更少' },
  { value: 60, label: '60%', hint: '较早压缩' },
  { value: 70, label: '70%（默认）', hint: '剩余约三成空间时压缩历史' },
  { value: 80, label: '80%', hint: '接近上限时才压缩，保留更多原始对话' },
  { value: 90, label: '90%', hint: '极限压缩，容易出现较长等待' }
])

export const AI_COMPRESS_THRESHOLD_MIN = 50
export const AI_COMPRESS_THRESHOLD_MAX = 90
export const AI_COMPRESS_THRESHOLD_DEFAULT = 70

export const AI_COMPRESS_KEEP_RECENT_OPTIONS = Object.freeze(
  [4, 6, 8, 10, 12].map((value) => ({ value, label: '{p0} 条消息', hint: '压缩后保留最近 {p0} 条消息原文' }))
)

export const AI_COMPRESS_KEEP_RECENT_MIN = 4
export const AI_COMPRESS_KEEP_RECENT_MAX = 12
export const AI_COMPRESS_KEEP_RECENT_DEFAULT = 6

export const AI_MAX_ATTACHMENT_OPTIONS = Object.freeze(
  [3, 6, 10, 15, 20].map((value) => ({ value, label: '{p0} 个', hint: '单条消息最多携带 {p0} 个附件' }))
)

export const AI_MAX_ATTACHMENTS_MIN = 1
export const AI_MAX_ATTACHMENTS_MAX = 20
export const AI_MAX_ATTACHMENTS_DEFAULT = 6

export const AI_MAX_IMAGE_MB_OPTIONS = Object.freeze(
  [5, 10, 20, 30, 50].map((value) => ({ value, label: '{p0} MB', hint: '单张图片不超过 {p0} MB' }))
)

export const AI_MAX_IMAGE_MB_MIN = 1
export const AI_MAX_IMAGE_MB_MAX = 50
export const AI_MAX_IMAGE_MB_DEFAULT = 10

export const AI_MAX_TEXT_KB_OPTIONS = Object.freeze(
  [128, 256, 512, 1024].map((value) => ({ value, label: '{p0} KB', hint: '单个文本附件不超过 {p0} KB' }))
)

export const AI_MAX_TEXT_KB_MIN = 32
export const AI_MAX_TEXT_KB_MAX = 4096
export const AI_MAX_TEXT_KB_DEFAULT = 256

function clampInt(value, min, max, fallback) {
  if (value === null || value === undefined || value === '') return fallback
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, Math.round(num)))
}

export function normalizeAiTimeout(value = undefined) {
  return clampInt(value, AI_TIMEOUT_MIN, AI_TIMEOUT_MAX, AI_TIMEOUT_DEFAULT)
}

export function normalizeAiCompressThreshold(value = undefined) {
  return clampInt(value, AI_COMPRESS_THRESHOLD_MIN, AI_COMPRESS_THRESHOLD_MAX, AI_COMPRESS_THRESHOLD_DEFAULT)
}

export function normalizeAiCompressKeepRecent(value = undefined) {
  return clampInt(value, AI_COMPRESS_KEEP_RECENT_MIN, AI_COMPRESS_KEEP_RECENT_MAX, AI_COMPRESS_KEEP_RECENT_DEFAULT)
}

export function normalizeAiMaxAttachments(value = undefined) {
  return clampInt(value, AI_MAX_ATTACHMENTS_MIN, AI_MAX_ATTACHMENTS_MAX, AI_MAX_ATTACHMENTS_DEFAULT)
}

export function normalizeAiMaxImageMb(value = undefined) {
  return clampInt(value, AI_MAX_IMAGE_MB_MIN, AI_MAX_IMAGE_MB_MAX, AI_MAX_IMAGE_MB_DEFAULT)
}

export function normalizeAiMaxTextKb(value = undefined) {
  return clampInt(value, AI_MAX_TEXT_KB_MIN, AI_MAX_TEXT_KB_MAX, AI_MAX_TEXT_KB_DEFAULT)
}

export function normalizeAiRuntimeLimits(raw = undefined) {
  const source = raw && typeof raw === 'object' ? raw : {}
  return {
    compressThreshold: normalizeAiCompressThreshold(source.compressThreshold),
    compressKeepRecent: normalizeAiCompressKeepRecent(source.compressKeepRecent),
    maxAttachments: normalizeAiMaxAttachments(source.maxAttachments),
    maxImageMb: normalizeAiMaxImageMb(source.maxImageMb),
    maxTextKb: normalizeAiMaxTextKb(source.maxTextKb)
  }
}

export const AI_AGENT_MAX_ITERATIONS_OPTIONS = Object.freeze(
  [5, 10, 15, 20, 30].map((value) => ({
    value,
    label: '{p0} 轮',
    hint: value === 20 ? '默认值，适合多步骤代码修改与排查任务' : '单次任务最多执行 {p0} 轮工具调用'
  }))
)

export const AI_AGENT_MAX_ITERATIONS_MIN = 3
export const AI_AGENT_MAX_ITERATIONS_MAX = 30
export const AI_AGENT_MAX_ITERATIONS_DEFAULT = 20

export const AI_AGENT_TIMEOUT_MIN_OPTIONS = Object.freeze(
  [1, 3, 5, 10, 20, 30].map((value) => ({
    value,
    label: '{p0} 分钟',
    hint: value === 5 ? '默认值，超时后停止本轮任务并给出提示' : '单次任务最长运行 {p0} 分钟'
  }))
)

export const AI_AGENT_TIMEOUT_MIN_MIN = 1
export const AI_AGENT_TIMEOUT_MIN_MAX = 30
export const AI_AGENT_TIMEOUT_MIN_DEFAULT = 5

export const AI_AGENT_PLAN_STEPS_OPTIONS = Object.freeze(
  [4, 6, 8, 10, 12].map((value) => ({
    value,
    label: '{p0} 步',
    hint: '规划器最多拆分 {p0} 个步骤，步骤越多计划越细'
  }))
)

export const AI_AGENT_PLAN_STEPS_MIN = 3
export const AI_AGENT_PLAN_STEPS_MAX = 12
export const AI_AGENT_PLAN_STEPS_DEFAULT = 8

export const AI_AGENT_PARALLEL_TOOLS_OPTIONS = Object.freeze(
  [1, 2, 4, 6, 8].map((value) => ({
    value,
    label: '{p0} 个',
    hint: value === 1 ? '逐个执行工具调用' : '同一轮最多并行执行 {p0} 个工具调用'
  }))
)

export const AI_AGENT_PARALLEL_TOOLS_MIN = 1
export const AI_AGENT_PARALLEL_TOOLS_MAX = 8
export const AI_AGENT_PARALLEL_TOOLS_DEFAULT = 4

export const AI_TOOL_RESULT_MAX_KB_OPTIONS = Object.freeze(
  [8, 16, 24, 32, 48].map((value) => ({
    value,
    label: '{p0} KB',
    hint: '单个工具结果超过 {p0} KB 时截断，完整内容可落盘分页读取'
  }))
)

export const AI_TOOL_RESULT_MAX_KB_MIN = 4
export const AI_TOOL_RESULT_MAX_KB_MAX = 64
export const AI_TOOL_RESULT_MAX_KB_DEFAULT = 24

export const AI_TOOL_RESULT_RUN_KB_OPTIONS = Object.freeze(
  [80, 160, 240, 320].map((value) => ({
    value,
    label: '{p0} KB',
    hint: '单次任务累计工具输出超过 {p0} KB 后，后续结果都会被截断'
  }))
)

export const AI_TOOL_RESULT_RUN_KB_MIN = 32
export const AI_TOOL_RESULT_RUN_KB_MAX = 512
export const AI_TOOL_RESULT_RUN_KB_DEFAULT = 160

export const AI_TOOL_RESULT_RETENTION_OPTIONS = Object.freeze(
  [1, 3, 7, 14, 30].map((value) => ({
    value,
    label: '{p0} 天',
    hint: '落盘的完整工具结果保留 {p0} 天后自动清理'
  }))
)

export const AI_TOOL_RESULT_RETENTION_MIN = 1
export const AI_TOOL_RESULT_RETENTION_MAX = 30
export const AI_TOOL_RESULT_RETENTION_DEFAULT = 7

export function normalizeAiAgentMaxIterations(value = undefined) {
  return clampInt(value, AI_AGENT_MAX_ITERATIONS_MIN, AI_AGENT_MAX_ITERATIONS_MAX, AI_AGENT_MAX_ITERATIONS_DEFAULT)
}

export function normalizeAiAgentTimeoutMin(value = undefined) {
  return clampInt(value, AI_AGENT_TIMEOUT_MIN_MIN, AI_AGENT_TIMEOUT_MIN_MAX, AI_AGENT_TIMEOUT_MIN_DEFAULT)
}

export function normalizeAiAgentPlanSteps(value = undefined) {
  return clampInt(value, AI_AGENT_PLAN_STEPS_MIN, AI_AGENT_PLAN_STEPS_MAX, AI_AGENT_PLAN_STEPS_DEFAULT)
}

export function normalizeAiAgentParallelTools(value = undefined) {
  return clampInt(value, AI_AGENT_PARALLEL_TOOLS_MIN, AI_AGENT_PARALLEL_TOOLS_MAX, AI_AGENT_PARALLEL_TOOLS_DEFAULT)
}

export function normalizeAiToolResultMaxKb(value = undefined) {
  return clampInt(value, AI_TOOL_RESULT_MAX_KB_MIN, AI_TOOL_RESULT_MAX_KB_MAX, AI_TOOL_RESULT_MAX_KB_DEFAULT)
}

export function normalizeAiToolResultRunKb(value = undefined) {
  return clampInt(value, AI_TOOL_RESULT_RUN_KB_MIN, AI_TOOL_RESULT_RUN_KB_MAX, AI_TOOL_RESULT_RUN_KB_DEFAULT)
}

export function normalizeAiToolResultRetentionDays(value = undefined) {
  return clampInt(value, AI_TOOL_RESULT_RETENTION_MIN, AI_TOOL_RESULT_RETENTION_MAX, AI_TOOL_RESULT_RETENTION_DEFAULT)
}

export function normalizeAiAgentRuntime(raw = undefined) {
  const source = raw && typeof raw === 'object' ? raw : {}
  return {
    maxIterations: normalizeAiAgentMaxIterations(source.maxIterations),
    timeoutMin: normalizeAiAgentTimeoutMin(source.timeoutMin),
    planSteps: normalizeAiAgentPlanSteps(source.planSteps),
    parallelTools: normalizeAiAgentParallelTools(source.parallelTools)
  }
}

export function normalizeAiToolResultBudget(raw = undefined) {
  const source = raw && typeof raw === 'object' ? raw : {}
  return {
    maxKb: normalizeAiToolResultMaxKb(source.maxKb),
    runKb: normalizeAiToolResultRunKb(source.runKb),
    retentionDays: normalizeAiToolResultRetentionDays(source.retentionDays)
  }
}

export const AI_PRESETS = Object.freeze([
  Object.freeze({
    id: 'thrifty',
    name: '省钱模式',
    description: '更早压缩历史，收紧轮次、时长与工具输出，优先控制 token 消耗',
    values: Object.freeze({
      temperature: 0.3,
      context: { compress_threshold: 60, keep_recent: 4 },
      agent: { max_iterations: 5, timeout_min: 3, max_plan_steps: 6, max_parallel_tools: 2 },
      tool_result: { max_kb: 16, run_kb: 80, retention_days: 7 }
    })
  }),
  Object.freeze({
    id: 'long-run',
    name: '长任务模式',
    description: '放宽轮次与时长、保留更多上下文，适合多步骤重构与排查',
    values: Object.freeze({
      temperature: null,
      context: { compress_threshold: 80, keep_recent: 10 },
      agent: { max_iterations: 20, timeout_min: 20, max_plan_steps: 12, max_parallel_tools: 6 },
      tool_result: { max_kb: 32, run_kb: 320, retention_days: 14 }
    })
  }),
  Object.freeze({
    id: 'strict',
    name: '严格审批',
    description: '所有写操作与破坏性操作执行前确认，并收紧并行与预算；适合生产库',
    values: Object.freeze({
      temperature: null,
      context: { compress_threshold: 70, keep_recent: 6 },
      agent: { max_iterations: 10, timeout_min: 5, max_plan_steps: 8, max_parallel_tools: 2, tool_policy: 'all' },
      tool_result: { max_kb: 24, run_kb: 160, retention_days: 7 }
    })
  })
])
