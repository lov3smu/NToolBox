import { getCapabilityByCliCommand, listCapabilities } from '../../../shared/capabilities'
import {
  CSS_SNIPPET_KINDS,
  HASH_ALGORITHM_IDS,
  HASH_OUTPUT_ENCODINGS,
  IDENTIFIER_FORMATS
} from '../../../shared/devTools'
import {
  DNS_RECORD_TYPES,
  HEADER_CHECK_METHODS,
  normalizeDnsTarget,
  normalizeHeaderCheckTarget,
  normalizePortProbeTarget
} from '../../../shared/systemTools'
import { t } from '../i18n'
import { compact, invalidValue, readBoolean, readInteger, readString, skillCommand } from './cliArgs'

// 能力清单决定命令绑定与对应技能；参数校验在共享适配器内保持原有 CLI 行为。
export function capabilityCliCommands(disabledModules: readonly string[] = []): string[] {
  return listCapabilities(disabledModules).flatMap((capability) =>
    capability.surfaces.cli ? [capability.surfaces.cli.command] : []
  )
}

function normalizeCodec(input) {
  const mode = readString(input, 'mode', { required: true })
  if (mode.error) return { ok: false, error: mode.error }
  const text = readString(input, 'text', { required: true })
  if (text.error) return { ok: false, error: text.error }
  const direction = input.direction === undefined ? 'encode' : input.direction
  if (direction !== 'encode' && direction !== 'decode') return invalidValue('direction', ['encode', 'decode'])
  return { ok: true, params: { mode: mode.value, direction, text: text.value } }
}

function normalizeText(input) {
  const operation = readString(input, 'operation', { required: true })
  if (operation.error) return { ok: false, error: operation.error }
  const text = readString(input, 'text', { required: true })
  if (text.error) return { ok: false, error: text.error }
  return { ok: true, params: { operation: operation.value, text: text.value } }
}

function normalizeRegex(input) {
  const pattern = readString(input, 'pattern', { required: true })
  if (pattern.error) return { ok: false, error: pattern.error }
  const text = readString(input, 'text', { required: true })
  if (text.error) return { ok: false, error: text.error }
  const flags = readString(input, 'flags')
  if (flags.error) return { ok: false, error: flags.error }
  const limit = readInteger(input, 'limit')
  if (limit.error) return { ok: false, error: limit.error }
  return {
    ok: true,
    params: compact({ pattern: pattern.value, text: text.value, flags: flags.value || '', limit: limit.value })
  }
}

function normalizeDiff(input) {
  const left = readString(input, 'left', { required: true })
  if (left.error) return { ok: false, error: left.error }
  const right = readString(input, 'right', { required: true })
  if (right.error) return { ok: false, error: right.error }
  const limit = readInteger(input, 'limit')
  if (limit.error) return { ok: false, error: limit.error }
  return {
    ok: true,
    params: compact({
      left: left.value,
      right: right.value,
      ignore_case: readBoolean(input, 'ignore_case').value,
      ignore_whitespace: readBoolean(input, 'ignore_whitespace').value,
      limit: limit.value
    })
  }
}

function normalizeTimestamp(input) {
  const dateString = readString(input, 'date_string')
  if (dateString.error) return { ok: false, error: dateString.error }
  const timezone = readString(input, 'timezone')
  if (timezone.error) return { ok: false, error: timezone.error }
  const hasTimestamp = input.timestamp !== undefined && input.timestamp !== null && input.timestamp !== ''
  if (!hasTimestamp && !dateString.value) {
    return { ok: false, error: t('缺少必填参数：{p0}', { p0: 'timestamp' }) }
  }
  let timestamp
  if (hasTimestamp) {
    timestamp = Number(input.timestamp)
    if (!Number.isFinite(timestamp)) return { ok: false, error: t('参数 {p0} 必须是整数', { p0: 'timestamp' }) }
  }
  return { ok: true, params: compact({ timestamp, date_string: dateString.value, timezone: timezone.value }) }
}

function normalizeJson(input) {
  const text = readString(input, 'text', { required: true })
  if (text.error) return { ok: false, error: text.error }
  const indent = readInteger(input, 'indent')
  if (indent.error) return { ok: false, error: indent.error }
  return { ok: true, params: compact({ json_string: text.value, indent: indent.value }) }
}

function normalizeJwt(input) {
  const token = readString(input, 'token', { required: true, max: 16384 })
  if (token.error) return { ok: false, error: token.error }
  const secret = readString(input, 'secret', { max: 4096 })
  if (secret.error) return { ok: false, error: secret.error }
  return { ok: true, params: compact({ token: token.value, secret: secret.value || undefined }) }
}

function normalizeHash(input) {
  const text = readString(input, 'text', { required: true })
  if (text.error) return { ok: false, error: text.error }
  const algorithm = readString(input, 'algorithm')
  if (algorithm.error) return { ok: false, error: algorithm.error }
  const normalizedAlgorithm = algorithm.value?.toLowerCase().replace(/[\s_-]/g, '')
  if (normalizedAlgorithm !== undefined && !HASH_ALGORITHM_IDS.includes(normalizedAlgorithm)) {
    return invalidValue('algorithm', HASH_ALGORITHM_IDS)
  }
  const output = readString(input, 'output')
  if (output.error) return { ok: false, error: output.error }
  if (output.value !== undefined && !HASH_OUTPUT_ENCODINGS.includes(output.value.toLowerCase())) {
    return invalidValue('output', HASH_OUTPUT_ENCODINGS)
  }
  const secret = readString(input, 'secret', { max: 4096 })
  if (secret.error) return { ok: false, error: secret.error }
  return {
    ok: true,
    params: compact({
      text: text.value,
      algorithm: normalizedAlgorithm,
      output: output.value?.toLowerCase(),
      secret: secret.value || undefined
    })
  }
}

function normalizeUuid(input) {
  const format = readString(input, 'format')
  if (format.error) return { ok: false, error: format.error }
  if (format.value !== undefined && !IDENTIFIER_FORMATS.includes(format.value.toLowerCase())) {
    return invalidValue('format', IDENTIFIER_FORMATS)
  }
  const count = readInteger(input, 'count')
  if (count.error) return { ok: false, error: count.error }
  if (count.value !== undefined && (count.value < 1 || count.value > 50)) {
    return { ok: false, error: t('参数 {p0} 取值无效，可选值：{p1}', { p0: 'count', p1: '1-50' }) }
  }
  return {
    ok: true,
    params: compact({
      format: format.value?.toLowerCase() || 'uuid',
      count: count.value,
      uppercase: readBoolean(input, 'uppercase').value
    })
  }
}

function normalizeColor(input) {
  const color = readString(input, 'color', { required: true, max: 100 })
  if (color.error) return { ok: false, error: color.error }
  return { ok: true, params: { color: color.value } }
}

function readOptionalNumber(input, key) {
  if (input[key] === undefined || input[key] === null || input[key] === '') return {}
  const parsed = Number(input[key])
  if (!Number.isFinite(parsed)) return { error: t('参数 {p0} 必须是数字', { p0: key }) }
  return { value: parsed }
}

function normalizeCss(input) {
  const kind = readString(input, 'css_kind')
  if (kind.error) return { ok: false, error: kind.error }
  if (kind.value !== undefined && !CSS_SNIPPET_KINDS.includes(kind.value.toLowerCase())) {
    return invalidValue('css_kind', CSS_SNIPPET_KINDS)
  }
  const colors: any = {}
  for (const key of ['color', 'color_a', 'color_b']) {
    const value = readString(input, key, { max: 100 })
    if (value.error) return { ok: false, error: value.error }
    if (value.value !== undefined) colors[key] = value.value
  }
  const numbers: any = {}
  for (const key of ['angle', 'x', 'y', 'blur', 'spread', 'glass_opacity', 'border_opacity', 'radius']) {
    const value = readOptionalNumber(input, key)
    if (value.error) return { ok: false, error: value.error }
    if (value.value !== undefined) numbers[key] = value.value
  }
  return {
    ok: true,
    params: compact({
      css_kind: kind.value?.toLowerCase() || 'gradient',
      ...colors,
      ...numbers,
      inset: readBoolean(input, 'inset').value
    })
  }
}

const WORKFLOW_ACTIONS = ['list', 'save', 'run', 'runs', 'get', 'delete', 'cancel']
const WORKFLOW_ACTION_HINTS = WORKFLOW_ACTIONS
const GIT_ACTIONS = [
  'status',
  'diff',
  'stage',
  'unstage',
  'commit',
  'branches',
  'create-branch',
  'checkout',
  'log',
  'show',
  'generate-message'
]
const GIT_STYLES = ['conventional', 'simple']
const SUBAGENT_DOMAINS = ['web', 'knowledge', 'database', 'utility']

function readStringArray(input, key) {
  const value = input[key]
  if (value === undefined || value === null) return {}
  if (Array.isArray(value)) {
    if (value.some((item) => typeof item !== 'string')) return { error: t('参数 {p0} 必须是字符串数组', { p0: key }) }
    return { value }
  }
  if (typeof value === 'string') {
    return {
      value: value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    }
  }
  return { error: t('参数 {p0} 必须是字符串数组', { p0: key }) }
}

function normalizeWorkflow(input) {
  const action = readString(input, 'action', { required: true })
  if (action.error) return { ok: false, error: action.error }
  if (!WORKFLOW_ACTIONS.includes(action.value)) return invalidValue('action', WORKFLOW_ACTION_HINTS)
  const workflowId = readString(input, 'workflow_id')
  if (workflowId.error) return { ok: false, error: workflowId.error }
  const runId = readString(input, 'run_id')
  if (runId.error) return { ok: false, error: runId.error }
  const text = readString(input, 'input')
  if (text.error) return { ok: false, error: text.error }
  const workspace = readString(input, 'workspace')
  if (workspace.error) return { ok: false, error: workspace.error }
  const limit = readInteger(input, 'limit')
  if (limit.error) return { ok: false, error: limit.error }
  if (limit.value !== undefined && (limit.value < 1 || limit.value > 50)) {
    return { ok: false, error: t('参数 {p0} 取值无效，可选值：{p1}', { p0: 'limit', p1: '1-50' }) }
  }
  let workflow
  if (input.workflow !== undefined) {
    if (typeof input.workflow === 'string') {
      try {
        workflow = JSON.parse(input.workflow)
      } catch {
        return { ok: false, error: t('参数 {p0} 必须是有效的 JSON 对象', { p0: 'workflow' }) }
      }
    } else {
      workflow = input.workflow
    }
    if (!workflow || typeof workflow !== 'object' || Array.isArray(workflow)) {
      return { ok: false, error: t('参数 {p0} 必须是 JSON 对象', { p0: 'workflow' }) }
    }
  }
  return {
    ok: true,
    params: compact({
      action: action.value,
      workflow_id: workflowId.value,
      run_id: runId.value,
      workflow,
      input: text.value,
      workspace: workspace.value,
      limit: limit.value
    })
  }
}

function normalizeGitWorkbench(input) {
  const action = readString(input, 'action', { required: true })
  if (action.error) return { ok: false, error: action.error }
  if (!GIT_ACTIONS.includes(action.value)) return invalidValue('action', GIT_ACTIONS)
  const path = readString(input, 'path')
  if (path.error) return { ok: false, error: path.error }
  const files = readStringArray(input, 'files')
  if (files.error) return { ok: false, error: files.error }
  const file = readString(input, 'file')
  if (file.error) return { ok: false, error: file.error }
  const message = readString(input, 'message')
  if (message.error) return { ok: false, error: message.error }
  const branch = readString(input, 'branch')
  if (branch.error) return { ok: false, error: branch.error }
  const hash = readString(input, 'hash')
  if (hash.error) return { ok: false, error: hash.error }
  const limit = readInteger(input, 'limit')
  if (limit.error) return { ok: false, error: limit.error }
  if (limit.value !== undefined && (limit.value < 1 || limit.value > 100)) {
    return { ok: false, error: t('参数 {p0} 取值无效，可选值：{p1}', { p0: 'limit', p1: '1-100' }) }
  }
  const style = readString(input, 'style')
  if (style.error) return { ok: false, error: style.error }
  if (style.value !== undefined && !GIT_STYLES.includes(style.value)) {
    return invalidValue('style', GIT_STYLES)
  }
  const scope = readString(input, 'scope')
  if (scope.error) return { ok: false, error: scope.error }
  return {
    ok: true,
    params: compact({
      action: action.value,
      path: path.value,
      files: files.value,
      all: readBoolean(input, 'all').value,
      file: file.value,
      staged: readBoolean(input, 'staged').value,
      message: message.value,
      branch: branch.value,
      hash: hash.value,
      limit: limit.value,
      style: style.value,
      scope: scope.value
    })
  }
}

function normalizeSubagent(input) {
  const task = readString(input, 'task', { max: 4000 })
  if (task.error) return { ok: false, error: task.error }
  const context = readString(input, 'context', { max: 4000 })
  if (context.error) return { ok: false, error: context.error }
  let tasks
  if (input.tasks !== undefined) {
    if (typeof input.tasks === 'string') {
      try {
        tasks = JSON.parse(input.tasks)
      } catch {
        return { ok: false, error: t('参数 {p0} 必须是有效的 JSON 数组', { p0: 'tasks' }) }
      }
    } else {
      tasks = input.tasks
    }
    if (!Array.isArray(tasks)) return { ok: false, error: t('参数 {p0} 必须是字符串数组', { p0: 'tasks' }) }
  }
  const domains = readStringArray(input, 'tool_domains')
  if (domains.error) return { ok: false, error: domains.error }
  if (domains.value && domains.value.some((item) => !SUBAGENT_DOMAINS.includes(item))) {
    return invalidValue('tool_domains', SUBAGENT_DOMAINS)
  }
  const concurrency = readInteger(input, 'max_concurrency')
  if (concurrency.error) return { ok: false, error: concurrency.error }
  if (concurrency.value !== undefined && (concurrency.value < 1 || concurrency.value > 4)) {
    return { ok: false, error: t('参数 {p0} 取值无效，可选值：{p1}', { p0: 'max_concurrency', p1: '1-4' }) }
  }
  const timeout = readInteger(input, 'timeout_seconds')
  if (timeout.error) return { ok: false, error: timeout.error }
  if (timeout.value !== undefined && (timeout.value < 5 || timeout.value > 300)) {
    return { ok: false, error: t('参数 {p0} 取值无效，可选值：{p1}', { p0: 'timeout_seconds', p1: '5-300' }) }
  }
  const budget = readInteger(input, 'token_budget')
  if (budget.error) return { ok: false, error: budget.error }
  if (budget.value !== undefined && (budget.value < 1000 || budget.value > 200000)) {
    return { ok: false, error: t('参数 {p0} 取值无效，可选值：{p1}', { p0: 'token_budget', p1: '1000-200000' }) }
  }
  const hasTask = typeof task.value === 'string' && Boolean(task.value.trim())
  const hasTasks = Array.isArray(tasks) && tasks.length > 0
  if (!hasTask && !hasTasks) return { ok: false, error: t('缺少必填参数：{p0}', { p0: 'task' }) }
  return {
    ok: true,
    params: compact({
      task: hasTask ? task.value : undefined,
      tasks: hasTasks ? tasks : undefined,
      context: context.value,
      tool_domains: domains.value && domains.value.length ? domains.value : undefined,
      max_concurrency: concurrency.value,
      timeout_seconds: timeout.value,
      token_budget: budget.value
    })
  }
}

function normalizeDnsLookup(input) {
  const host = readString(input, 'host', { required: true, max: 253 })
  if (host.error) return { ok: false, error: host.error }
  const type = readString(input, 'type', { max: 16 })
  if (type.error) return { ok: false, error: type.error }
  if (type.value !== undefined && !normalizeDnsTarget({ host: 'example.com', type: type.value })) {
    return invalidValue('type', DNS_RECORD_TYPES)
  }
  const target = normalizeDnsTarget({ host: host.value, type: type.value })
  if (!target) {
    return { ok: false, error: t('参数 {p0} 取值无效，可选值：{p1}', { p0: 'host', p1: '域名或 IP' }) }
  }
  return { ok: true, params: { host: target.host, type: target.type } }
}

function normalizePortProbe(input) {
  const host = readString(input, 'host', { required: true, max: 253 })
  if (host.error) return { ok: false, error: host.error }
  const port = readInteger(input, 'port', { required: true })
  if (port.error) return { ok: false, error: port.error }
  if (port.value < 1 || port.value > 65535) {
    return { ok: false, error: t('参数 {p0} 取值无效，可选值：{p1}', { p0: 'port', p1: '1-65535' }) }
  }
  const timeout = readInteger(input, 'timeout_ms')
  if (timeout.error) return { ok: false, error: timeout.error }
  if (timeout.value !== undefined && (timeout.value < 500 || timeout.value > 15000)) {
    return { ok: false, error: t('参数 {p0} 取值无效，可选值：{p1}', { p0: 'timeout_ms', p1: '500-15000' }) }
  }
  const target = normalizePortProbeTarget({ host: host.value, port: port.value, timeoutMs: timeout.value })
  if (!target) {
    return { ok: false, error: t('参数 {p0} 取值无效，可选值：{p1}', { p0: 'host', p1: '主机名或 IP' }) }
  }
  return { ok: true, params: compact({ host: target.host, port: target.port, timeout_ms: timeout.value }) }
}

function normalizeHeaderCheck(input) {
  const url = readString(input, 'url', { required: true, max: 2048 })
  if (url.error) return { ok: false, error: url.error }
  const method = readString(input, 'method', { max: 16 })
  if (method.error) return { ok: false, error: method.error }
  const upperMethod = method.value === undefined ? undefined : method.value.trim().toUpperCase()
  if (upperMethod !== undefined && !HEADER_CHECK_METHODS.includes(upperMethod)) {
    return invalidValue('method', HEADER_CHECK_METHODS)
  }
  const timeout = readInteger(input, 'timeout_ms')
  if (timeout.error) return { ok: false, error: timeout.error }
  if (timeout.value !== undefined && (timeout.value < 500 || timeout.value > 15000)) {
    return { ok: false, error: t('参数 {p0} 取值无效，可选值：{p1}', { p0: 'timeout_ms', p1: '500-15000' }) }
  }
  const target = normalizeHeaderCheckTarget({ url: url.value, method: upperMethod, timeoutMs: timeout.value })
  if (!target) {
    return { ok: false, error: t('参数 {p0} 取值无效，可选值：{p1}', { p0: 'url', p1: 'http/https 地址' }) }
  }
  return {
    ok: true,
    params: compact({ url: target.url, method: upperMethod, timeout_ms: timeout.value })
  }
}

const NORMALIZERS = {
  codec: normalizeCodec,
  text: normalizeText,
  regex: normalizeRegex,
  diff: normalizeDiff,
  timestamp: normalizeTimestamp,
  json: normalizeJson,
  jwt: normalizeJwt,
  hash: normalizeHash,
  uuid: normalizeUuid,
  color: normalizeColor,
  css: normalizeCss,
  workflow: normalizeWorkflow,
  'git-workbench': normalizeGitWorkbench,
  subagent: normalizeSubagent,
  'dns-lookup': normalizeDnsLookup,
  'port-probe': normalizePortProbe,
  'header-check': normalizeHeaderCheck
}

function capabilitySkillCommand(capability, params) {
  const skill = capability.surfaces.skill
  if (!skill) return { ok: false, error: t('能力 {p0} 未绑定技能', { p0: capability.id }) }
  const payload = skill.action ? compact({ action: skill.action, ...params }) : compact(params)
  return skillCommand(skill.name, payload)
}

export function normalizeCapabilityCliCommand(name, input, disabledModules: readonly string[] = []) {
  const capability = getCapabilityByCliCommand(name, disabledModules)
  if (!capability) return null
  const normalizer = NORMALIZERS[capability.id]
  if (!normalizer) return null
  const result = normalizer(input)
  if (!result?.ok) return result || { ok: false, error: t('能力参数无效：{p0}', { p0: capability.id }) }
  return capabilitySkillCommand(capability, result.params)
}
