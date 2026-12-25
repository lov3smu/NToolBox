import { HTTP_METHODS } from './httpClient.js'
import { normalizeRecipeSteps } from './recipes.js'
import { normalizeToolPolicy } from './aiBehavior.js'

export const SCHEDULE_LIMITS = Object.freeze({
  max: 20,
  nameLength: 60,
  intervalMin: 5,
  intervalMax: 10080,
  headersLength: 4000,
  bodyLength: 20000,
  inputLength: 100000,
  promptLength: 4000,
  summaryLength: 500,
  cronLength: 80,
  workspaceLength: 500
})

export const AGENT_TASK_LIMITS = Object.freeze({
  iterationsMin: 1,
  iterationsMax: 30,
  iterationsDefault: 10,
  timeoutMin: 1,
  timeoutMax: 60,
  timeoutDefault: 10,
  retriesMax: 3
})

export const SCHEDULE_MODES = Object.freeze([
  { value: 'interval', label: '按间隔' },
  { value: 'daily', label: '每天定时' },
  { value: 'cron', label: 'Cron 表达式' }
])

export const SCHEDULE_ACTIONS = Object.freeze([
  { value: 'http', label: '发送 HTTP 请求', hint: '按计划请求地址并记录状态码与耗时' },
  { value: 'recipe', label: '运行 Recipe', hint: '按步骤处理输入文本，结果写入输出目录' },
  { value: 'ai', label: '定时 AI 任务', hint: '让 AI 按提示词处理输入文本，结果写入输出目录' },
  {
    value: 'agent',
    label: '后台 Agent 任务',
    hint: '以 Agent 模式后台执行提示词，可调用工具，结果写入暂存区与活动时间线'
  },
  { value: 'clipboard-clear', label: '清空剪贴板历史', hint: '定期清理剪贴板记录，保护隐私' }
])

const ACTION_VALUES = SCHEDULE_ACTIONS.map((item) => item.value)
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/
const CRON_LOOKUP_DAYS = 366

// 支持 5 位标准表达式（分 时 日 月 周）以及 Cron 生成器的 6/7 位格式（秒 分 时 日 月 周 [年]）
const CRON_FIELDS = [
  { min: 0, max: 59 },
  { min: 0, max: 23 },
  { min: 1, max: 31 },
  { min: 1, max: 12 },
  { min: 0, max: 7 },
  { min: 1970, max: 2100 }
]

const CRON_MONTH_ALIASES = {
  JAN: 1,
  FEB: 2,
  MAR: 3,
  APR: 4,
  MAY: 5,
  JUN: 6,
  JUL: 7,
  AUG: 8,
  SEP: 9,
  OCT: 10,
  NOV: 11,
  DEC: 12
}

const CRON_WEEK_ALIASES = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 }

function expandCronAliases(field, aliases) {
  return String(field).replace(/[A-Za-z]+/g, (token) => {
    const value = aliases[token.toUpperCase()]
    return value === undefined ? token : String(value)
  })
}

function cronError(error, params: any = {}) {
  return { ok: false, error, params }
}

function parseCronField(item, { min, max }): any {
  let range = item
  let step = 1
  const stepMatch = /^(.+)\/(\d+)$/.exec(item)
  if (stepMatch) {
    range = stepMatch[1]
    step = Number(stepMatch[2])
    if (!Number.isInteger(step) || step <= 0) return cronError('Cron 步长必须是正整数', { p0: item })
  }
  let start
  let end
  if (range === '*') {
    start = min
    end = max
  } else if (range.includes('-')) {
    const [from, to] = range.split('-')
    if (from === '' || to === '') return cronError('Cron 字段「{p0}」超出范围', { p0: item })
    start = Number(from)
    end = Number(to)
  } else {
    start = Number(range)
    end = stepMatch ? max : start
  }
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < min || end > max || start > end) {
    return cronError('Cron 字段「{p0}」超出范围', { p0: item })
  }
  const values = new Set()
  for (let value = start; value <= end; value += step) values.add(value)
  return { ok: true, values }
}

function parseCronGroup(field, limits): any {
  const values = new Set()
  for (const item of String(field).split(',')) {
    if (!item) return cronError('Cron 字段「{p0}」超出范围', { p0: field })
    const parsed = parseCronField(item, limits)
    if (!parsed.ok) return parsed
    for (const value of parsed.values) values.add(value)
  }
  return { ok: true, values }
}

export function parseCronExpression(expression): any {
  const raw = String(expression || '').trim()
  const parts = raw ? raw.split(/\s+/) : []
  if (parts.length < 5 || parts.length > 7) {
    return cronError('Cron 表达式需要 5 到 7 个字段（分 时 日 月 周）')
  }
  const withSeconds = parts.length >= 6
  const offset = withSeconds ? 1 : 0

  const minuteField = parts[offset]
  const hourField = parts[offset + 1]
  let domField = parts[offset + 2]
  const monthField = parts[offset + 3]
  let dowField = parts[offset + 4]
  if (domField === '?') domField = '*'
  else if (domField.includes('?')) return cronError('Cron 通配符「?」只能用于日或周字段')
  if (dowField === '?') dowField = '*'
  else if (dowField.includes('?')) return cronError('Cron 通配符「?」只能用于日或周字段')
  if ([minuteField, hourField, monthField].some((field) => field.includes('?'))) {
    return cronError('Cron 通配符「?」只能用于日或周字段')
  }
  const monthExpanded = expandCronAliases(monthField, CRON_MONTH_ALIASES)
  const dowExpanded = expandCronAliases(dowField, CRON_WEEK_ALIASES)
  if (/[A-Za-z#]/.test(domField) || /[A-Za-z#]/.test(monthExpanded) || /[A-Za-z#]/.test(dowExpanded)) {
    return cronError('暂不支持 L、W、# 等特殊字符')
  }

  if (withSeconds) {
    const seconds = parseCronGroup(parts[0], CRON_FIELDS[0])
    if (!seconds.ok) return seconds
    if (seconds.values.size !== 1 || !seconds.values.has(0)) {
      return cronError('Cron 秒字段仅支持 0（按分钟调度）')
    }
  }
  const minutes = parseCronGroup(minuteField, CRON_FIELDS[0])
  if (!minutes.ok) return minutes
  const hours = parseCronGroup(hourField, CRON_FIELDS[1])
  if (!hours.ok) return hours
  const daysOfMonth = parseCronGroup(domField, CRON_FIELDS[2])
  if (!daysOfMonth.ok) return daysOfMonth
  const months = parseCronGroup(monthExpanded, CRON_FIELDS[3])
  if (!months.ok) return months
  const daysOfWeek = parseCronGroup(dowExpanded, CRON_FIELDS[4])
  if (!daysOfWeek.ok) return daysOfWeek
  if (daysOfWeek.values.has(7)) daysOfWeek.values.add(0)

  let years = null
  if (parts.length === 7) {
    const parsedYears = parseCronGroup(parts[6], CRON_FIELDS[5])
    if (!parsedYears.ok) return parsedYears
    years = parsedYears.values
  }

  return {
    ok: true,
    minutes: minutes.values,
    hours: hours.values,
    daysOfMonth: daysOfMonth.values,
    months: months.values,
    daysOfWeek: daysOfWeek.values,
    years,
    domWildcard: domField === '*',
    dowWildcard: dowField === '*'
  }
}

function cronDayMatches(cron, date) {
  if (!cron.months.has(date.getMonth() + 1)) return false
  if (cron.years && !cron.years.has(date.getFullYear())) return false
  const domMatch = cron.daysOfMonth.has(date.getDate())
  const dowMatch = cron.daysOfWeek.has(date.getDay())
  if (cron.domWildcard && cron.dowWildcard) return true
  if (cron.domWildcard) return dowMatch
  if (cron.dowWildcard) return domMatch
  return domMatch || dowMatch
}

function cronDayAnchor(now, offsetDays) {
  const day = new Date(now)
  day.setHours(12, 0, 0, 0)
  day.setDate(day.getDate() + offsetDays)
  return day
}

export function cronPreviousRun(cron, now = Date.now()) {
  if (!cron?.ok) return 0
  const anchor = new Date(now)
  anchor.setSeconds(0, 0)
  for (let offset = 0; offset <= CRON_LOOKUP_DAYS; offset += 1) {
    const day = cronDayAnchor(now, -offset)
    if (!cronDayMatches(cron, day)) continue
    const maxMinute = offset === 0 ? anchor.getHours() * 60 + anchor.getMinutes() : 23 * 60 + 59
    for (let minute = maxMinute; minute >= 0; minute -= 1) {
      const hour = Math.floor(minute / 60)
      if (!cron.hours.has(hour) || !cron.minutes.has(minute % 60)) continue
      const result = new Date(day)
      result.setHours(hour, minute % 60, 0, 0)
      return result.getTime()
    }
  }
  return 0
}

export function cronNextRun(cron, now = Date.now()) {
  if (!cron?.ok) return 0
  const anchor = new Date(now)
  anchor.setSeconds(0, 0)
  for (let offset = 0; offset <= CRON_LOOKUP_DAYS; offset += 1) {
    const day = cronDayAnchor(now, offset)
    if (!cronDayMatches(cron, day)) continue
    const minMinute = offset === 0 ? anchor.getHours() * 60 + anchor.getMinutes() + 1 : 0
    for (let minute = minMinute; minute <= 23 * 60 + 59; minute += 1) {
      const hour = Math.floor(minute / 60)
      if (!cron.hours.has(hour) || !cron.minutes.has(minute % 60)) continue
      const result = new Date(day)
      result.setHours(hour, minute % 60, 0, 0)
      return result.getTime()
    }
  }
  return 0
}

export function createScheduledTaskId() {
  const random = Math.random().toString(36).slice(2, 8)
  return `task-${Date.now().toString(36)}-${random}`
}

export function scheduleModeLabel(task) {
  if (!task) return ''
  if (task.mode === 'cron') return `Cron ${task.cronExpression || ''}`.trim()
  if (task.mode === 'daily') return `每天 ${task.time}`
  if (task.intervalMinutes % 60 === 0) return `每 ${task.intervalMinutes / 60} 小时`
  return `每 ${task.intervalMinutes} 分钟`
}

export function scheduleActionLabel(task) {
  return SCHEDULE_ACTIONS.find((item) => item.value === task?.action)?.label || ''
}

function clampInteger(value, min, max, fallback) {
  const num = Math.floor(Number(value))
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, num))
}

export function normalizeScheduledTask(raw = undefined) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const action = ACTION_VALUES.includes(source.action) ? source.action : 'http'
  const mode = source.mode === 'daily' || source.mode === 'cron' ? source.mode : 'interval'
  const intervalMinutes = Math.min(
    SCHEDULE_LIMITS.intervalMax,
    Math.max(SCHEDULE_LIMITS.intervalMin, Math.floor(Number(source.intervalMinutes) || 60))
  )
  const time = TIME_PATTERN.test(String(source.time || '')) ? String(source.time) : '09:00'
  const cronExpression = String(source.cronExpression || '0 9 * * *')
    .trim()
    .slice(0, SCHEDULE_LIMITS.cronLength)

  return {
    id: typeof source.id === 'string' && source.id.trim() ? source.id.trim() : '',
    name: String(source.name || '')
      .trim()
      .slice(0, SCHEDULE_LIMITS.nameLength),
    action,
    method: HTTP_METHODS.includes(String(source.method || '').toUpperCase())
      ? String(source.method).toUpperCase()
      : 'GET',
    url: typeof source.url === 'string' ? source.url.trim() : '',
    headers: typeof source.headers === 'string' ? source.headers.slice(0, SCHEDULE_LIMITS.headersLength) : '',
    body: typeof source.body === 'string' ? source.body.slice(0, SCHEDULE_LIMITS.bodyLength) : '',
    steps: normalizeRecipeSteps(source.steps),
    input: typeof source.input === 'string' ? source.input.slice(0, SCHEDULE_LIMITS.inputLength) : '',
    prompt: typeof source.prompt === 'string' ? source.prompt.slice(0, SCHEDULE_LIMITS.promptLength) : '',
    directory: typeof source.directory === 'string' ? source.directory.trim() : '',
    workspace:
      typeof source.workspace === 'string' ? source.workspace.trim().slice(0, SCHEDULE_LIMITS.workspaceLength) : '',
    approvalPolicy: normalizeToolPolicy(source.approvalPolicy, 'all'),
    maxIterations: clampInteger(
      source.maxIterations,
      AGENT_TASK_LIMITS.iterationsMin,
      AGENT_TASK_LIMITS.iterationsMax,
      AGENT_TASK_LIMITS.iterationsDefault
    ),
    timeoutMinutes: clampInteger(
      source.timeoutMinutes,
      AGENT_TASK_LIMITS.timeoutMin,
      AGENT_TASK_LIMITS.timeoutMax,
      AGENT_TASK_LIMITS.timeoutDefault
    ),
    retries: clampInteger(source.retries, 0, AGENT_TASK_LIMITS.retriesMax, 0),
    useContext: source.useContext !== false,
    saveStaging: source.saveStaging !== false,
    mode,
    intervalMinutes,
    time,
    cronExpression,
    enabled: source.enabled !== false,
    createdAt: Number(source.createdAt) || 0,
    lastRunAt: Number(source.lastRunAt) || 0,
    lastStatus: source.lastStatus === 'success' || source.lastStatus === 'error' ? source.lastStatus : '',
    lastError: typeof source.lastError === 'string' ? source.lastError.slice(0, SCHEDULE_LIMITS.summaryLength) : '',
    lastSummary:
      typeof source.lastSummary === 'string' ? source.lastSummary.slice(0, SCHEDULE_LIMITS.summaryLength) : ''
  }
}

export function normalizeScheduledTasks(raw = undefined) {
  if (!Array.isArray(raw)) return []
  const tasks: any[] = []
  const seen = new Set()
  for (const entry of raw) {
    if (tasks.length >= SCHEDULE_LIMITS.max) break
    const task = normalizeScheduledTask(entry)
    if (!task.id || seen.has(task.id)) continue
    seen.add(task.id)
    tasks.push(task)
  }
  return tasks
}

export function scheduledTaskReady(task) {
  if (!task || !task.enabled) return false
  if (task.mode === 'cron' && !parseCronExpression(task.cronExpression).ok) return false
  if (task.action === 'http') return Boolean(task.url)
  if (task.action === 'recipe') return task.steps.length > 0 && Boolean(task.input)
  if (task.action === 'ai') return Boolean(task.prompt.trim())
  if (task.action === 'agent') return Boolean(task.prompt.trim())
  return task.action === 'clipboard-clear'
}

export function scheduledTaskDue(task, now = Date.now()) {
  if (!scheduledTaskReady(task)) return false
  const base = task.lastRunAt || task.createdAt || now
  if (task.mode === 'interval') {
    return now - base >= task.intervalMinutes * 60 * 1000
  }
  if (task.mode === 'cron') {
    const previous = cronPreviousRun(parseCronExpression(task.cronExpression), now)
    if (!previous) return false
    // 应用未运行期间错过的计划点只补跑最近一次
    return previous >= (task.createdAt || 0) && (!task.lastRunAt || task.lastRunAt < previous)
  }
  const [hour, minute] = task.time.split(':').map(Number)
  const anchor = new Date(now)
  anchor.setHours(hour, minute, 0, 0)
  let scheduled = anchor.getTime()
  if (now < scheduled) scheduled -= 24 * 60 * 60 * 1000
  const createdAt = task.createdAt || 0
  if (createdAt > scheduled) return false
  return !task.lastRunAt || task.lastRunAt < scheduled
}

export function scheduledTaskNextRun(task, now = Date.now()) {
  if (!task || !task.enabled) return 0
  if (task.mode === 'interval') {
    const base = task.lastRunAt || task.createdAt || now
    return base + task.intervalMinutes * 60 * 1000
  }
  if (task.mode === 'cron') {
    return cronNextRun(parseCronExpression(task.cronExpression), now)
  }
  const [hour, minute] = task.time.split(':').map(Number)
  const next = new Date(now)
  next.setHours(hour, minute, 0, 0)
  if (next.getTime() <= now) next.setDate(next.getDate() + 1)
  return next.getTime()
}
