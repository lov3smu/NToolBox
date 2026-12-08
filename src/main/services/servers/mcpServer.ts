import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import {
  MCP_SERVER_PROTOCOL_VERSION,
  MCP_SERVER_TOOL_DEFINITIONS,
  MCP_SERVER_TOOL_NAMES,
  getMcpServerTool,
  isMcpServerConnectionTool,
  normalizeMcpServerConfig
} from '../../../shared/mcpServer'
import { log } from '../../utils/index'
import { getAppPaths } from '../../utils/appPaths'
import { getConfig } from '.././config'
import { prepareConnectionSkillParams } from '.././database/readOnlyConnection'
import { executeSkill } from '.././extensions/skills'
import { t } from '.././i18n'

// 本机 MCP Server：外部客户端通过 http://127.0.0.1:<port>/mcp 调用内置只读工具。
// 令牌首次启用时生成并保存在数据目录（0600），不进入 config.json 与配置导出。
const TOKEN_FILE = 'mcp-server.json'
const MAX_BODY_BYTES = 2 * 1024 * 1024
const SUPPORTED_PROTOCOL_VERSIONS = new Set(['2024-11-05', '2025-03-26', '2025-06-18'])

let server = null
let currentPort = 0
let token = ''
let lastError = ''
let appVersion = ''
let startedAt = 0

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
  return {
    enabled: settings.enabled,
    port: settings.port,
    running: Boolean(server),
    url: serverUrl(),
    token: server ? token : '',
    error: lastError,
    protocolVersion: MCP_SERVER_PROTOCOL_VERSION,
    tools: [...MCP_SERVER_TOOL_NAMES],
    startedAt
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
  const host = typeof header === 'string' ? header.trim().toLowerCase() : ''
  return host === '127.0.0.1' || host.startsWith('127.0.0.1:')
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

async function runTool(name, input) {
  const definition = getMcpServerTool(name)
  if (!definition) return { ok: false, error: t('未知的 MCP 工具：{p0}', { p0: name }) }
  const params = input && typeof input === 'object' && !Array.isArray(input) ? { ...input } : null
  if (!params) return { ok: false, error: t('工具参数必须是对象') }

  if (isMcpServerConnectionTool(name)) {
    const prepared = await prepareConnectionSkillParams(definition.skill, params)
    if (!prepared.ok) return { ok: false, error: prepared.error }
  }

  const result: any = await executeSkill(definition.skill, params)
  if (!result || typeof result !== 'object') return { ok: false, error: t('工具执行失败') }
  if (result.success === false) {
    return { ok: false, error: String(result.error || result.content || t('工具执行失败')) }
  }
  return {
    ok: true,
    content: typeof result.content === 'string' ? result.content : '',
    metadata: result.metadata && typeof result.metadata === 'object' ? result.metadata : null
  }
}

async function handleToolCall(id, params) {
  const name = typeof params?.name === 'string' ? params.name : ''
  if (!MCP_SERVER_TOOL_NAMES.includes(name)) {
    return rpcResult(id, {
      content: [{ type: 'text', text: t('未知的 MCP 工具：{p0}', { p0: name }) }],
      isError: true
    })
  }
  try {
    const result: any = await runTool(name, params?.arguments)
    if (!result.ok) {
      return rpcResult(id, {
        content: [{ type: 'text', text: result.error }],
        isError: true
      })
    }
    const content = result.content || JSON.stringify(result.metadata || {})
    const payload: any = {
      content: [{ type: 'text', text: content }],
      isError: false
    }
    if (result.metadata) payload.structuredContent = result.metadata
    return rpcResult(id, payload)
  } catch (error) {
    log.warn('MCP 工具调用失败:', error.message)
    return rpcResult(id, {
      content: [{ type: 'text', text: error?.message || t('工具执行失败') }],
      isError: true
    })
  }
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
    return rpcResult(id, {
      tools: MCP_SERVER_TOOL_DEFINITIONS.map((tool) => ({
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
  try {
    instance.closeAllConnections?.()
    instance.close()
  } catch {
    // 关闭失败不影响后续重启或退出
  }
}

async function startServer(port) {
  stopServer()
  lastError = ''
  token = ensureToken()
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
    lastError = ''
    return getMcpServerStatus()
  }
  if (server && currentPort === settings.port) return getMcpServerStatus()
  await startServer(settings.port)
  return getMcpServerStatus()
}

export function stopMcpServer() {
  stopServer()
  lastError = ''
}
