import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import {
  MCP_GATEWAY_TOOL_DEFINITIONS,
  MCP_SERVER_PROTOCOL_VERSION,
  MCP_SERVER_TOOL_DEFINITIONS,
  getMcpServerTool,
  isMcpGatewayTool,
  isMcpServerConnectionTool,
  maskPiiDeep,
  maskPiiText,
  normalizeMcpServerConfig
} from '../../../shared/mcpServer'
import { getCapabilityMcpMetadata } from '../../../shared/capabilities'
import { log } from '../../utils/index'
import { getAppPaths } from '../../utils/appPaths'
import { getConfig } from '.././config'
import { classifyToolRisk } from '.././agent/toolPolicy'
import { chat } from '.././agent/chat'
import { prepareConnectionSkillParams } from '.././database/readOnlyConnection'
import { executeSkill, getSkillToolDefinitions } from '.././extensions/skills'
import { t } from '.././i18n'

// 本机 MCP Server：外部客户端通过 http://127.0.0.1:<port>/mcp 调用内置只读工具与自定义技能，
// 并提供渐进式工具发现、权限白名单、限流、审计与 PII 脱敏。
// 令牌首次启用时生成并保存在数据目录（0600），不进入 config.json 与配置导出。
const TOKEN_FILE = 'mcp-server.json'
const AUDIT_FILE = 'mcp-audit.jsonl'
const AUDIT_MAX_BYTES = 512 * 1024
const AUDIT_MEMORY_LIMIT = 50
const MAX_BODY_BYTES = 2 * 1024 * 1024
const RATE_WINDOW_MS = 60 * 1000
const SUPPORTED_PROTOCOL_VERSIONS = new Set(['2024-11-05', '2025-03-26', '2025-06-18'])

let server = null
let currentPort = 0
let token = ''
let lastError = ''
let appVersion = ''
let startedAt = 0
let activeSettings = null
const rateBuckets: Record<string, number[]> = { discovery: [], business: [] }
let auditEntries: any[] = []
const auditStats = createEmptyStats()

function createEmptyStats() {
  return {
    calls: 0,
    success: 0,
    errors: 0,
    denied: 0,
    rateLimited: 0,
    totalDurationMs: 0,
    lastCallAt: 0
  }
}

function getCurrentSettings() {
  if (server && activeSettings) return activeSettings
  return normalizeMcpServerConfig(getConfig().extensions?.mcp_server)
}

function auditPath() {
  return path.join(getAppPaths().dataDir, AUDIT_FILE)
}

function appendAuditFile(entry) {
  try {
    const target = auditPath()
    fs.mkdirSync(path.dirname(target), { recursive: true })
    try {
      const stat = fs.statSync(target)
      if (stat.size > AUDIT_MAX_BYTES) fs.renameSync(target, `${target}.1`)
    } catch {
      // 审计文件首次写入或无法读取大小时直接追加
    }
    fs.appendFileSync(target, `${JSON.stringify(entry)}\n`, { mode: 0o600 })
  } catch (error) {
    log.warn('写入 MCP 审计日志失败:', error.message)
  }
}

function summarizeAuditArgs(args, settings) {
  let text: string
  try {
    text = JSON.stringify(args ?? {})
  } catch {
    text = String(args ?? '')
  }
  if (settings.mask_pii) text = maskPiiText(text)
  return text.slice(0, 500)
}

function recordAudit(settings, { tool, via = 'direct', status, duration = 0, args, error = '' }) {
  const entry = {
    ts: Date.now(),
    tool: String(tool || '').slice(0, 80),
    via,
    status: status === 'success' ? 'success' : status === 'denied' ? 'denied' : 'error',
    duration: Math.max(0, Math.round(Number(duration) || 0)),
    args: summarizeAuditArgs(args, settings),
    error: (settings.mask_pii ? maskPiiText(String(error || '')) : String(error || '')).slice(0, 300)
  }
  auditStats.calls += 1
  if (entry.status === 'success') auditStats.success += 1
  else if (entry.status === 'denied') auditStats.denied += 1
  else auditStats.errors += 1
  auditStats.totalDurationMs += entry.duration
  auditStats.lastCallAt = entry.ts
  auditEntries.push(entry)
  if (auditEntries.length > AUDIT_MEMORY_LIMIT) auditEntries = auditEntries.slice(-AUDIT_MEMORY_LIMIT)
  if (settings.audit_log) appendAuditFile(entry)
  return entry
}

function consumeRateLimit(settings, bucket: 'discovery' | 'business' = 'business') {
  const limit = Number(settings.rate_limit_per_min) || 0
  if (limit <= 0) return true
  const now = Date.now()
  const timestamps = rateBuckets[bucket]
  const active = timestamps.filter((ts) => now - ts < RATE_WINDOW_MS)
  if (active.length >= limit) {
    rateBuckets[bucket] = active
    return false
  }
  active.push(now)
  rateBuckets[bucket] = active
  return true
}

function isToolPermitted(name, settings) {
  return settings.allowed_tools.length === 0 || settings.allowed_tools.includes(name)
}

function getSkillToolDefinition(skill) {
  try {
    const definitions = typeof getSkillToolDefinitions === 'function' ? getSkillToolDefinitions() : []
    return (Array.isArray(definitions) ? definitions : []).find((item) => item?.function?.name === skill) || null
  } catch {
    return null
  }
}

function getCustomToolDefinitions(settings) {
  return (settings.custom_tools || []).map((entry) => {
    const definition = getSkillToolDefinition(entry.skill)
    const parameters =
      definition?.function?.parameters && typeof definition.function.parameters === 'object'
        ? definition.function.parameters
        : { type: 'object', properties: {}, additionalProperties: true }
    const description =
      entry.description || definition?.function?.description || t('调用 NToolBox 技能 {p0}', { p0: entry.skill })
    return {
      name: entry.name,
      skill: entry.skill,
      description,
      inputSchema: parameters,
      custom: true
    }
  })
}

function getExposedTools(settings) {
  return [...MCP_SERVER_TOOL_DEFINITIONS, ...getCustomToolDefinitions(settings)]
}

function resolveExposedTool(name, settings) {
  if (getMcpServerTool(name)) return getMcpServerTool(name)
  return getCustomToolDefinitions(settings).find((tool) => tool.name === name) || null
}

function tokenPath() {
  return path.join(getAppPaths().dataDir, TOKEN_FILE)
}

function readToken() {
  try {
    const raw = JSON.parse(fs.readFileSync(tokenPath(), 'utf8'))
    return typeof raw?.token === 'string' ? raw.token.trim() : ''
  } catch {
    return ''
  }
}

function writeToken(value) {
  const target = tokenPath()
  const dir = path.dirname(target)
  fs.mkdirSync(dir, { recursive: true })
  const temp = `${target}.${process.pid}.tmp`
  fs.writeFileSync(temp, JSON.stringify({ token: value }), { mode: 0o600 })
  fs.renameSync(temp, target)
  if (process.platform !== 'win32') fs.chmodSync(target, 0o600)
}

function ensureToken() {
  const existing = readToken()
  if (existing) return existing
  const created = crypto.randomBytes(32).toString('hex')
  writeToken(created)
  return created
}

function serverUrl() {
  return currentPort ? `http://127.0.0.1:${currentPort}/mcp` : ''
}

export function getMcpServerStatus() {
  const settings = normalizeMcpServerConfig(getConfig().extensions?.mcp_server)
  const exposedTools = settings.progressive_discovery
    ? [...MCP_GATEWAY_TOOL_DEFINITIONS]
    : getExposedTools(settings).filter((tool) => isToolPermitted(tool.name, settings))
  return {
    enabled: settings.enabled,
    port: settings.port,
    running: Boolean(server),
    url: serverUrl(),
    token: server ? token : '',
    error: lastError,
    protocolVersion: MCP_SERVER_PROTOCOL_VERSION,
    tools: exposedTools.map((tool) => tool.name),
    startedAt,
    gateway: {
      progressiveDiscovery: settings.progressive_discovery,
      allowedTools: [...settings.allowed_tools],
      rateLimitPerMin: settings.rate_limit_per_min,
      auditLog: settings.audit_log,
      maskPii: settings.mask_pii,
      allowWrite: settings.allow_write,
      allowDestructive: settings.allow_destructive,
      customTools: settings.custom_tools.map((tool) => ({ ...tool }))
    },
    stats: { ...auditStats },
    recentAudit: auditEntries.map((entry) => ({ ...entry }))
  }
}

function sendJson(res, status, payload, extraHeaders: any = {}) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...extraHeaders
  })
  res.end(body)
}

function isLoopbackHost(header) {
  const raw = typeof header === 'string' ? header.trim().toLowerCase() : ''
  if (!raw || /[\s/@?#]/.test(raw)) return false
  let parsed
  try {
    parsed = new URL(`http://${raw}`)
  } catch {
    return false
  }
  if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) return false
  const hostname = parsed.hostname
  const loopback = hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]' || hostname === '::1'
  if (!loopback) return false
  // Host 带端口时必须与当前监听端口一致，避免 Host 头被替换为任意端口
  if (parsed.port && currentPort && Number(parsed.port) !== currentPort) return false
  return true
}

function isAuthorized(req) {
  const header = typeof req.headers.authorization === 'string' ? req.headers.authorization : ''
  const provided = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!provided || !token) return false
  const left = Buffer.from(provided)
  const right = Buffer.from(token)
  return left.length === right.length && crypto.timingSafeEqual(left, right)
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks: any[] = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        const error = new (globalThis as any).Error(t('请求体过大'))
        ;(error as any).status = 413
        req.destroy()
        reject(error)
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        const error = new (globalThis as any).Error(t('请求格式错误'))
        ;(error as any).status = 400
        reject(error)
      }
    })
    req.on('error', reject)
  })
}

function rpcResult(id, result) {
  return { jsonrpc: '2.0', id, result }
}

function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } }
}

function maskGatewayText(settings, message) {
  const text = String(message ?? '')
  return settings.mask_pii ? maskPiiText(text) : text
}

async function runTool(definition, input, settings) {
  const params = input && typeof input === 'object' && !Array.isArray(input) ? { ...input } : null
  if (!params) return { ok: false, error: t('工具参数必须是对象') }
  const risk = classifyToolRisk(definition.skill, params)
  if (risk.level !== 'read') {
    if (!settings.allow_write) {
      return {
        ok: false,
        denied: true,
        error: t('MCP 网关当前为只读模式，已拒绝写操作：{p0}', { p0: risk.summary || definition.skill })
      }
    }
    if (risk.level === 'destructive' && !settings.allow_destructive) {
      return {
        ok: false,
        denied: true,
        error: t('MCP 网关未启用破坏性操作，已拒绝：{p0}', { p0: risk.summary || definition.skill })
      }
    }
  }

  if (
    isMcpServerConnectionTool(definition.name) ||
    definition.skill === 'db-query' ||
    definition.skill === 'db-schema'
  ) {
    const prepared = await prepareConnectionSkillParams(definition.skill, params)
    if (!prepared.ok) return { ok: false, error: prepared.error }
  }

  const config = getConfig()
  const runtime = {
    runChat: chat,
    providerType: config.ai?.provider || '',
    workspacePath: typeof params.path === 'string' ? params.path.trim() : '',
    usageSource: 'chat'
  }
  const result: any = await executeSkill(definition.skill, params, runtime)
  if (!result || typeof result !== 'object') return { ok: false, error: t('工具执行失败') }
  if (result.success === false) {
    return { ok: false, error: String(result.error || result.content || t('工具执行失败')) }
  }
  const rawContent = typeof result.content === 'string' ? result.content : ''
  const content = settings.mask_pii ? maskPiiText(rawContent) : rawContent
  const rawMetadata = result.metadata && typeof result.metadata === 'object' ? result.metadata : null
  const metadata = rawMetadata && settings.mask_pii ? maskPiiDeep(rawMetadata) : rawMetadata
  return { ok: true, content, metadata }
}

async function executeExposedToolCall(id, name, rawArgs, settings, via) {
  const started = Date.now()
  const definition = resolveExposedTool(name, settings)
  if (!definition) {
    const message = t('未知的 MCP 工具：{p0}', { p0: name })
    recordAudit(settings, {
      tool: name,
      via,
      status: 'denied',
      duration: Date.now() - started,
      args: rawArgs,
      error: message
    })
    return rpcResult(id, {
      content: [{ type: 'text', text: message }],
      isError: true
    })
  }
  if (!isToolPermitted(name, settings)) {
    const message = t('MCP 网关未授权调用该工具：{p0}', { p0: name })
    recordAudit(settings, {
      tool: name,
      via,
      status: 'denied',
      duration: Date.now() - started,
      args: rawArgs,
      error: message
    })
    return rpcResult(id, {
      content: [{ type: 'text', text: message }],
      isError: true
    })
  }
  try {
    const result: any = await runTool(definition, rawArgs, settings)
    const duration = Date.now() - started
    if (!result.ok) {
      const message = maskGatewayText(settings, result.error)
      recordAudit(settings, {
        tool: name,
        via,
        status: result.denied ? 'denied' : 'error',
        duration,
        args: rawArgs,
        error: message
      })
      return rpcResult(id, {
        content: [{ type: 'text', text: message }],
        isError: true
      })
    }
    recordAudit(settings, { tool: name, via, status: 'success', duration, args: rawArgs })
    const content = result.content || JSON.stringify(result.metadata || {})
    const payload: any = {
      content: [{ type: 'text', text: content }],
      isError: false
    }
    if (result.metadata) payload.structuredContent = result.metadata
    return rpcResult(id, payload)
  } catch (error) {
    log.warn('MCP 工具调用失败:', error.message)
    const message = maskGatewayText(settings, error?.message || t('工具执行失败'))
    recordAudit(settings, {
      tool: name,
      via,
      status: 'error',
      duration: Date.now() - started,
      args: rawArgs,
      error: message
    })
    return rpcResult(id, {
      content: [{ type: 'text', text: message }],
      isError: true
    })
  }
}

async function handleGatewayCall(id, name, rawArgs, settings) {
  const args = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs : {}
  if (name === 'ntb_tool_search') {
    const query = typeof args.query === 'string' ? args.query.trim().toLowerCase() : ''
    const rawLimit = Math.floor(Number(args.limit))
    const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, rawLimit)) : 20
    const tools = getExposedTools(settings)
      .filter((tool) => isToolPermitted(tool.name, settings))
      .filter((tool) => {
        if (!query) return true
        const capabilities = getCapabilityMcpMetadata(tool.name, tool.skill, getConfig()?.app?.disabled_modules || [])
        const haystack = [
          tool.name,
          tool.description,
          tool.skill,
          ...capabilities.flatMap((item) => [item.id, item.title, item.description])
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        return haystack.includes(query)
      })
      .slice(0, limit)
      .map((tool) => {
        const capabilities = getCapabilityMcpMetadata(tool.name, tool.skill, getConfig()?.app?.disabled_modules || [])
        return {
          name: tool.name,
          summary: String(tool.description || '').slice(0, 120),
          source: tool.custom ? 'custom' : 'builtin',
          ...(capabilities.length ? { capabilities: capabilities.map((item) => item.id) } : {})
        }
      })
    const text = tools.map((tool) => `${tool.name}: ${tool.summary}`).join('\n') || t('没有匹配的工具')
    return rpcResult(id, {
      content: [{ type: 'text', text }],
      structuredContent: { tools }
    })
  }
  if (name === 'ntb_tool_describe') {
    const names = Array.isArray(args.names)
      ? args.names.filter((item) => typeof item === 'string' && item.trim()).slice(0, 20)
      : []
    const tools: any[] = []
    const missing: string[] = []
    for (const toolName of names) {
      const definition = resolveExposedTool(toolName, settings)
      if (!definition || !isToolPermitted(toolName, settings)) {
        missing.push(toolName)
        continue
      }
      const capabilities = getCapabilityMcpMetadata(
        definition.name,
        definition.skill,
        getConfig()?.app?.disabled_modules || []
      )
      tools.push({
        name: definition.name,
        description: definition.description,
        inputSchema: definition.inputSchema,
        source: definition.custom ? 'custom' : 'builtin',
        ...(capabilities.length ? { capabilities } : {})
      })
    }
    const payload = { tools, missing }
    return rpcResult(id, {
      content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      structuredContent: payload
    })
  }
  if (name === 'ntb_tool_call') {
    const target = typeof args.name === 'string' ? args.name.trim() : ''
    if (!target) {
      return rpcResult(id, {
        content: [{ type: 'text', text: t('缺少必填参数：{p0}', { p0: 'name' }) }],
        isError: true
      })
    }
    if (isMcpGatewayTool(target)) {
      return rpcResult(id, {
        content: [{ type: 'text', text: t('未知的 MCP 工具：{p0}', { p0: target }) }],
        isError: true
      })
    }
    return await executeExposedToolCall(id, target, args.arguments, settings, 'progressive')
  }
  return rpcError(id, -32601, t('不支持的方法：{p0}', { p0: name }))
}

async function handleToolCall(id, params) {
  const settings = getCurrentSettings()
  const name = typeof params?.name === 'string' ? params.name : ''
  if (isMcpGatewayTool(name)) {
    return await handleGatewayCall(id, name, params?.arguments, settings)
  }
  return await executeExposedToolCall(id, name, params?.arguments, settings, 'direct')
}

async function handleRpc(message) {
  if (!message || typeof message !== 'object' || Array.isArray(message)) {
    return rpcError(null, -32600, t('无效的 JSON-RPC 请求'))
  }
  const method = typeof message.method === 'string' ? message.method : ''
  const id = message.id
  const hasId = Object.prototype.hasOwnProperty.call(message, 'id')

  if (method === 'initialize') {
    const requested = message.params?.protocolVersion
    return rpcResult(id, {
      protocolVersion: SUPPORTED_PROTOCOL_VERSIONS.has(requested) ? requested : MCP_SERVER_PROTOCOL_VERSION,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'NToolBox', version: appVersion || '0.0.0' }
    })
  }
  if (method === 'notifications/initialized' || method === 'notifications/cancelled' || !hasId) {
    return null
  }
  if (method === 'ping') return rpcResult(id, {})
  if (method === 'tools/list') {
    const settings = getCurrentSettings()
    const tools = settings.progressive_discovery
      ? MCP_GATEWAY_TOOL_DEFINITIONS
      : getExposedTools(settings).filter((tool) => isToolPermitted(tool.name, settings))
    return rpcResult(id, {
      tools: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema
      }))
    })
  }
  if (method === 'tools/call') return await handleToolCall(id, message.params)
  if (method === 'resources/list') return rpcResult(id, { resources: [] })
  if (method === 'prompts/list') return rpcResult(id, { prompts: [] })
  return rpcError(id, -32601, t('不支持的方法：{p0}', { p0: method }))
}

async function handleRequest(req, res) {
  if (!req.url || req.url.split('?')[0] !== '/mcp') {
    sendJson(res, 404, { error: t('接口不存在') })
    return
  }
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: t('仅支持 POST') }, { Allow: 'POST' })
    return
  }
  // 拒绝浏览器跨源请求，避免任意网页探测本机接口
  if (req.headers.origin) {
    sendJson(res, 403, { error: t('仅接受本机请求') })
    return
  }
  if (!isLoopbackHost(req.headers.host)) {
    sendJson(res, 403, { error: t('仅接受本机请求') })
    return
  }
  if (!isAuthorized(req)) {
    sendJson(res, 401, { error: t('未授权的请求') })
    return
  }
  const contentType = String(req.headers['content-type'] || '').toLowerCase()
  if (!contentType.startsWith('application/json')) {
    sendJson(res, 415, { error: t('请求格式错误') })
    return
  }
  let payload
  try {
    payload = await readJsonBody(req)
  } catch (error) {
    sendJson(res, (error as any).status || 400, { error: error.message || t('请求格式错误') })
    return
  }

  const messages = Array.isArray(payload) ? payload : [payload]
  const bucket = messages.some((message) => message && typeof message === 'object' && message.method === 'tools/call')
    ? 'business'
    : 'discovery'
  if (!consumeRateLimit(getCurrentSettings(), bucket)) {
    auditStats.rateLimited += 1
    sendJson(res, 429, { error: t('请求过于频繁，请稍后再试') }, { 'Retry-After': '60' })
    return
  }

  if (Array.isArray(payload)) {
    const responses: any[] = []
    for (const message of payload) {
      const response = await handleRpc(message)
      if (response) responses.push(response)
    }
    if (responses.length === 0) {
      res.writeHead(202)
      res.end()
      return
    }
    sendJson(res, 200, responses)
    return
  }

  const response = await handleRpc(payload)
  if (!response) {
    res.writeHead(202)
    res.end()
    return
  }
  sendJson(res, 200, response)
}

function stopServer() {
  if (!server) return
  const instance = server
  server = null
  currentPort = 0
  startedAt = 0
  rateBuckets.discovery = []
  rateBuckets.business = []
  try {
    instance.closeAllConnections?.()
    instance.close()
  } catch {
    // 关闭失败不影响后续重启或退出
  }
}

async function startServer(port, settings) {
  stopServer()
  lastError = ''
  token = ensureToken()
  activeSettings = settings
  rateBuckets.discovery = []
  rateBuckets.business = []
  auditEntries = []
  Object.assign(auditStats, createEmptyStats())
  const instance = http.createServer((req, res) => {
    handleRequest(req, res).catch((error) => {
      log.warn('MCP Server 请求失败:', error.message)
      if (!res.headersSent) sendJson(res, 500, { error: t('请求处理失败') })
    })
  })

  await new Promise((resolve) => {
    const onError = (error) => {
      instance.off('listening', onListening)
      lastError =
        error.code === 'EADDRINUSE'
          ? t('端口 {p0} 已被占用，无法启动 MCP Server', { p0: port })
          : t('启动 MCP Server 失败：{p0}', { p0: error.message })
      log.warn('启动 MCP Server 失败:', error.message)
      resolve(false)
    }
    const onListening = () => {
      instance.off('error', onError)
      resolve(true)
    }
    instance.once('error', onError)
    instance.once('listening', onListening)
    instance.listen(port, '127.0.0.1')
  }).then((ok) => {
    if (!ok) {
      try {
        instance.close()
      } catch {
        // 未监听成功时关闭可能抛错
      }
      return
    }
    server = instance
    currentPort = port
    startedAt = Date.now()
    server.on('error', (error) => log.warn('MCP Server 异常:', error.message))
    log.info(`MCP Server 已启动：127.0.0.1:${port}`)
  })
}

export async function applyMcpServerConfig(config = getConfig(), options: any = {}) {
  if (typeof options.version === 'string' && options.version) appVersion = options.version
  const settings = normalizeMcpServerConfig(config.extensions?.mcp_server)
  if (!settings.enabled) {
    stopServer()
    activeSettings = settings
    lastError = ''
    return getMcpServerStatus()
  }
  if (server && currentPort === settings.port) {
    activeSettings = settings
    return getMcpServerStatus()
  }
  await startServer(settings.port, settings)
  return getMcpServerStatus()
}

export function stopMcpServer() {
  stopServer()
  lastError = ''
}
