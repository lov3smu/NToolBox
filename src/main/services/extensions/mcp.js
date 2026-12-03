import path from 'path'
import fs from 'fs'
import os from 'os'
import { spawn } from 'child_process'
import { t } from '../i18n.js'
import { log } from '../../utils'
import { getConfig } from '../config.js'
import { buildMcpToolName, isMcpToolName, normalizeMcpServers, parseMcpToolName } from '../../../shared/mcp.js'
import { pickMailDraftTool, pickMailSendTool } from '../../../shared/emailTemplates.js'
import { getNetworkEnv, netFetch } from '../network.js'
import { getDataDir } from '../../utils/path'
import { clearMcpAuditLog as clearAuditLog, getMcpAuditLog as getAuditLog, recordMcpToolCall } from './mcpAudit.js'

const PROTOCOL_VERSION = '2024-11-05'
const CLIENT_INFO = { name: 'NToolBox', version: '1.0.0' }
const REQUEST_TIMEOUT = 30 * 1000
const CALL_TIMEOUT = 2 * 60 * 1000
const MAX_BUFFER_SIZE = 4 * 1024 * 1024
const MAX_TOOLS_PER_SERVER = 200
const MEMORY_SERVER_PACKAGE = '@modelcontextprotocol/server-memory'
const MAX_RECONNECT_ATTEMPTS = 3
const RECONNECT_BASE_DELAY = 2000

function trimError(error) {
  const text = String(error?.message || error || t('未知错误'))
    .replace(/\s+/g, ' ')
    .trim()
  return text.slice(0, 300)
}

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export function resolveMcpEndpointUrl(data, base) {
  try {
    const origin = new URL(base).origin
    const target = new URL(String(data || '').trim(), base)
    if (target.origin !== origin) return ''
    return target.toString()
  } catch {
    return ''
  }
}

function timeoutError(method, timeout) {
  return new Error(t('MCP 请求超时（{p0}，{p1} 秒）', { p0: method, p1: Math.round(timeout / 1000) }))
}

function missingResponseError(method) {
  return new Error(t('MCP 服务未返回请求 {p0} 的响应', { p0: method }))
}

function httpStatusError(status, statusText, detail) {
  const text = String(detail || statusText || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300)
  const error = new Error(
    t('MCP 服务返回 HTTP {p0}：{p1}', {
      p0: status,
      p1: text || '-'
    })
  )
  error.isHttpStatus = true
  return error
}

// 解析 SSE 事件流：data 行以换行拼接，空行分隔事件
function createSseParser(onEvent) {
  let buffer = ''
  return (chunk) => {
    buffer += chunk
    if (buffer.length > MAX_BUFFER_SIZE) {
      buffer = ''
      return
    }
    let index = buffer.indexOf('\n\n')
    while (index >= 0) {
      const block = buffer.slice(0, index)
      buffer = buffer.slice(index + 2)
      let event = 'message'
      const data = []
      for (const line of block.split('\n')) {
        if (!line || line.startsWith(':')) continue
        const colon = line.indexOf(':')
        const field = colon < 0 ? line : line.slice(0, colon)
        const value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '')
        if (field === 'event') event = value || 'message'
        else if (field === 'data') data.push(value)
      }
      if (data.length) onEvent({ event, data: data.join('\n') })
      index = buffer.indexOf('\n\n')
    }
  }
}

async function readEventStream(response, onEvent, { signal, shouldStop } = {}) {
  const reader = response.body?.getReader()
  if (!reader) throw new Error(t('MCP 服务未返回事件流'))
  const decoder = new TextDecoder()
  const feed = createSseParser(onEvent)
  try {
    while (!signal?.aborted) {
      const { done, value } = await reader.read()
      if (done) return
      feed(decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n'))
      if (shouldStop?.()) return
    }
  } finally {
    try {
      await reader.cancel()
    } catch {
      // 流已结束
    }
  }
}

// 官方 memory 服务默认把知识图谱写进 npx 缓存目录，清缓存会连带删除；未显式配置时落到数据目录
function buildServerEnv(server) {
  const env = { ...process.env, ...getNetworkEnv(), ...server.env }
  const commandLine = [server.command, ...(server.args || [])].join(' ')
  if (!env.MEMORY_FILE_PATH && commandLine.includes(MEMORY_SERVER_PACKAGE)) {
    try {
      const memoryDir = path.join(getDataDir(), 'mcp')
      fs.mkdirSync(memoryDir, { recursive: true, mode: 0o700 })
      const memoryFile = path.join(memoryDir, 'memory.jsonl')
      migrateLegacyMemoryFile(memoryFile, server)
      env.MEMORY_FILE_PATH = memoryFile
    } catch (error) {
      log.warn(`MCP ${server.name} 记忆文件目录创建失败: ${error.message}`)
    }
  }
  return env
}

function npxCacheRoots() {
  const roots = []
  if (process.env.npm_config_cache) roots.push(path.join(process.env.npm_config_cache, '_npx'))
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    roots.push(path.join(process.env.LOCALAPPDATA, 'npm-cache', '_npx'))
  }
  roots.push(path.join(os.homedir(), '.npm', '_npx'))
  return roots
}

function migrateLegacyMemoryFile(target, server) {
  if (fs.existsSync(target)) return
  let newest = null
  for (const cacheRoot of npxCacheRoots()) {
    let entries
    try {
      entries = fs.readdirSync(cacheRoot, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const legacy = path.join(cacheRoot, entry.name, 'node_modules', MEMORY_SERVER_PACKAGE, 'dist', 'memory.jsonl')
      try {
        const stat = fs.statSync(legacy)
        if (!newest || stat.mtimeMs > newest.mtimeMs) newest = { file: legacy, mtimeMs: stat.mtimeMs }
      } catch {
        // 未命中该 npx 缓存条目
      }
    }
  }
  if (!newest) return
  try {
    fs.copyFileSync(newest.file, target)
    if (process.platform !== 'win32') fs.chmodSync(target, 0o600)
    log.info(`MCP ${server.name} 旧记忆文件已迁移到 ${target}`)
  } catch (error) {
    log.warn(`MCP ${server.name} 旧记忆文件迁移失败: ${error.message}`)
  }
}

function spawnServer(server) {
  return new Promise((resolve, reject) => {
    const attempt = (command, overrideArgs) => {
      let child
      try {
        child = spawn(command, overrideArgs ?? server.args, {
          cwd: server.cwd || undefined,
          // MCP 子进程（npx/uvx）只认代理环境变量；server.env 优先于全局网络配置
          env: buildServerEnv(server),
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true
        })
      } catch (error) {
        reject(error)
        return
      }

      const onError = (error) => {
        child.removeListener('spawn', onSpawn)
        // Windows 下 npx/pnpm 等脚本需要带 .cmd 后缀才能被 spawn 解析
        if (process.platform === 'win32' && error.code === 'ENOENT' && !path.extname(server.command)) {
          attempt(`${server.command}.cmd`, server.args)
          return
        }
        if (error.code === 'ENOENT') {
          reject(
            new Error(t('启动命令 {p0} 不存在，请先安装该命令并确认它在 PATH 中', { p0: server.command }), {
              cause: error
            })
          )
          return
        }
        reject(error)
      }
      const onSpawn = () => {
        child.removeListener('error', onError)
        resolve(child)
      }

      child.once('error', onError)
      child.once('spawn', onSpawn)
    }

    attempt(server.command)
  })
}

export class McpClient {
  constructor(server) {
    this.server = server
    this.type = server.type === 'http' || server.type === 'sse' ? server.type : 'stdio'
    this.child = null
    this.buffer = ''
    this.nextId = 1
    this.pending = new Map()
    this.closed = false
    this.started = false
    this.stderrTail = []
    this.sessionId = ''
    this.protocolVersion = ''
    this.endpointUrl = ''
    this.sseAbort = null
    this.onToolsChanged = null
    this.onExit = null
  }

  async start() {
    if (this.type === 'stdio') await this._startStdio()
    else if (this.type === 'sse') await this._startSse()

    const init = await this.request('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: CLIENT_INFO
    })
    this.protocolVersion = typeof init?.protocolVersion === 'string' ? init.protocolVersion : PROTOCOL_VERSION
    this.notify('notifications/initialized', {})

    const tools = []
    let cursor = ''
    for (let page = 0; page < 10; page += 1) {
      const result = await this.request('tools/list', cursor ? { cursor } : {})
      if (Array.isArray(result?.tools)) tools.push(...result.tools)
      cursor = typeof result?.nextCursor === 'string' ? result.nextCursor : ''
      if (!cursor || tools.length >= MAX_TOOLS_PER_SERVER) break
    }

    log.info(
      `MCP 服务 ${this.server.name} 已连接（${this.type}），协议 ${this.protocolVersion}，工具 ${tools.length} 个`
    )
    this.started = true
    return tools.slice(0, MAX_TOOLS_PER_SERVER)
  }

  async _startStdio() {
    const child = await spawnServer(this.server)
    this.child = child

    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => this._handleData(chunk))
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => this._handleStderr(chunk))
    child.once('exit', (code, signal) => this._handleExit(code, signal))
    child.stdin.on('error', (error) => log.debug(`MCP ${this.server.name} stdin 写入失败: ${error.message}`))
  }

  async _startSse() {
    const controller = new AbortController()
    this.sseAbort = controller
    let response
    try {
      response = await netFetch(this.server.url, {
        method: 'GET',
        headers: {
          accept: 'text/event-stream',
          'cache-control': 'no-cache',
          ...(this.server.headers || {})
        },
        signal: controller.signal
      })
    } catch (error) {
      throw new Error(t('MCP SSE 连接失败：{p0}', { p0: trimError(error) }), { cause: error })
    }
    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      throw httpStatusError(response.status, response.statusText, detail)
    }
    if (!response.body) throw new Error(t('MCP 服务未返回事件流'))

    const endpoint = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._sseEndpointSettle = null
        reject(timeoutError('endpoint', REQUEST_TIMEOUT))
      }, REQUEST_TIMEOUT)
      this._sseEndpointSettle = (error, url) => {
        clearTimeout(timer)
        this._sseEndpointSettle = null
        if (error) reject(error)
        else resolve(url)
      }
    })

    readEventStream(
      response,
      (event) => {
        if (event.event === 'endpoint') {
          const target = resolveMcpEndpointUrl(event.data, this.server.url)
          if (!target) {
            this._sseEndpointSettle?.(new Error(t('MCP 服务返回的 endpoint 地址无效')))
            return
          }
          this.endpointUrl = target
          this._sseEndpointSettle?.(null, target)
          return
        }
        if (event.event !== 'message') return
        const message = parseJson(event.data)
        if (message) this._handleMessage(message)
      },
      { signal: controller.signal }
    )
      .then(() => {
        if (!this.closed) this._notifyTransportLoss(t('MCP SSE 连接已断开'))
      })
      .catch((error) => {
        if (this.closed) return
        this._sseEndpointSettle?.(error)
        this._notifyTransportLoss(trimError(error))
      })

    this.endpointUrl = await endpoint
  }

  request(method, params, timeout = REQUEST_TIMEOUT) {
    if (this.closed) return Promise.reject(new Error(t('MCP 服务未连接')))
    if (this.type === 'stdio' && !this.child) return Promise.reject(new Error(t('MCP 服务未连接')))

    const id = this.nextId
    this.nextId += 1
    const message = { jsonrpc: '2.0', id, method, params }
    if (this.type === 'stdio') return this._stdioRequest(message, timeout)
    if (this.type === 'sse') return this._sseRequest(message, timeout)
    return this._httpRequest(message, timeout)
  }

  _stdioRequest(message, timeout) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(message.id)
        reject(timeoutError(message.method, timeout))
      }, timeout)

      this.pending.set(message.id, { resolve, reject, timer })
      try {
        this.child.stdin.write(`${JSON.stringify(message)}\n`, 'utf8')
      } catch (error) {
        clearTimeout(timer)
        this.pending.delete(message.id)
        reject(error)
      }
    })
  }

  _httpRequest(message, timeout) {
    return new Promise((resolve, reject) => {
      let settled = false
      const controller = new AbortController()
      const finish = (fn, value) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        fn(value)
      }
      const timer = setTimeout(() => {
        controller.abort()
        finish(reject, timeoutError(message.method, timeout))
      }, timeout)

      ;(async () => {
        try {
          const response = await this._post(message, controller.signal)
          const contentType = String(response.headers.get('content-type') || '').toLowerCase()
          if (contentType.includes('text/event-stream')) {
            await readEventStream(
              response,
              (event) => {
                if (event.event !== 'message') return
                const payload = parseJson(event.data)
                if (!payload) return
                if (payload.id !== message.id) {
                  this._handleMessage(payload)
                  return
                }
                if (payload.error) finish(reject, new Error(trimError(payload.error)))
                else finish(resolve, payload.result)
              },
              { signal: controller.signal, shouldStop: () => settled }
            )
            finish(reject, missingResponseError(message.method))
            return
          }

          const text = await response.text()
          const parsed = text.trim() ? parseJson(text) : null
          const list = Array.isArray(parsed) ? parsed : parsed ? [parsed] : []
          let matched = false
          for (const item of list) {
            if (item?.id === message.id) {
              matched = true
              if (item.error) finish(reject, new Error(trimError(item.error)))
              else finish(resolve, item.result)
              continue
            }
            this._handleMessage(item)
          }
          if (!matched) finish(reject, missingResponseError(message.method))
        } catch (error) {
          if (!settled) {
            if (!controller.signal.aborted && !error?.isHttpStatus) this._notifyTransportLoss(trimError(error))
            finish(reject, error)
          }
        }
      })()
    })
  }

  _sseRequest(message, timeout) {
    return new Promise((resolve, reject) => {
      if (!this.endpointUrl) {
        reject(new Error(t('MCP SSE 通道尚未就绪')))
        return
      }
      const entry = {
        timer: null,
        resolve: (value) => {
          clearTimeout(entry.timer)
          resolve(value)
        },
        reject: (error) => {
          clearTimeout(entry.timer)
          reject(error)
        }
      }
      entry.timer = setTimeout(() => {
        this.pending.delete(message.id)
        reject(timeoutError(message.method, timeout))
      }, timeout)
      this.pending.set(message.id, entry)

      this._post(message, undefined, this.endpointUrl)
        .then((response) => response.text().catch(() => ''))
        .catch((error) => {
          if (!this.pending.has(message.id)) return
          this.pending.delete(message.id)
          entry.reject(error)
        })
    })
  }

  async _post(payload, signal, url = this.server.url) {
    const headers = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(this.server.headers || {})
    }
    if (this.sessionId) headers['mcp-session-id'] = this.sessionId
    if (this.protocolVersion) headers['mcp-protocol-version'] = this.protocolVersion

    const response = await netFetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal
    })
    const session = response.headers.get('mcp-session-id')
    if (session) this.sessionId = session
    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      throw httpStatusError(response.status, response.statusText, detail)
    }
    return response
  }

  notify(method, params) {
    if (this.closed) return
    const message = { jsonrpc: '2.0', method, params }
    if (this.type === 'stdio') {
      if (!this.child) return
      try {
        this.child.stdin.write(`${JSON.stringify(message)}\n`, 'utf8')
      } catch (error) {
        log.debug(`MCP ${this.server.name} 通知发送失败: ${error.message}`)
      }
      return
    }

    const url = this.type === 'sse' ? this.endpointUrl : this.server.url
    if (!url) return
    this._post(message, undefined, url)
      .then((response) => response.text().catch(() => ''))
      .catch((error) => log.debug(`MCP ${this.server.name} 通知发送失败: ${trimError(error)}`))
  }

  callTool(toolName, args) {
    return this.request('tools/call', { name: toolName, arguments: args || {} }, CALL_TIMEOUT)
  }

  stop() {
    this.closed = true
    this._rejectPending(new Error(t('MCP 服务已停止')))
    if (this.type !== 'stdio') {
      this.sseAbort?.abort()
      if (this.type === 'http' && this.sessionId) {
        netFetch(this.server.url, {
          method: 'DELETE',
          headers: { 'mcp-session-id': this.sessionId, ...(this.server.headers || {}) }
        })
          .then((response) => response.text().catch(() => ''))
          .catch(() => {})
      }
      return
    }
    if (!this.child) return
    const child = this.child
    this.child = null
    try {
      child.kill()
    } catch (error) {
      log.debug(`MCP ${this.server.name} 停止失败: ${error.message}`)
    }
  }

  _rejectPending(error) {
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer)
      entry.reject(error)
    }
    this.pending.clear()
  }

  _notifyTransportLoss(reason) {
    if (this.closed) return
    this.closed = true
    const message = reason || t('MCP 服务连接已断开')
    this._rejectPending(new Error(message))
    log.warn(`MCP 服务 ${this.server.name} 连接中断: ${message}`)
    if (typeof this.onToolsChanged === 'function') this.onToolsChanged()
    if (typeof this.onExit === 'function') this.onExit({ code: null, signal: null, reason: message })
  }

  _handleStderr(chunk) {
    const text = String(chunk || '').trim()
    if (!text) return
    log.debug(`MCP ${this.server.name} stderr: ${text.slice(-500)}`)
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed) continue
      this.stderrTail.push(trimmed.slice(0, 300))
      if (this.stderrTail.length > 20) this.stderrTail.shift()
    }
  }

  _handleData(chunk) {
    this.buffer += chunk
    if (this.buffer.length > MAX_BUFFER_SIZE) {
      this.buffer = ''
      log.warn(`MCP ${this.server.name} 输出超过上限，已丢弃缓冲区`)
      return
    }

    let index = this.buffer.indexOf('\n')
    while (index >= 0) {
      const line = this.buffer.slice(0, index).trim()
      this.buffer = this.buffer.slice(index + 1)
      if (line) this._handleLine(line)
      index = this.buffer.indexOf('\n')
    }
  }

  _handleLine(line) {
    const message = parseJson(line)
    if (!message || typeof message !== 'object') {
      log.debug(`MCP ${this.server.name} 返回非 JSON 内容: ${line.slice(0, 200)}`)
      return
    }
    if (this._replyUnsupported(message)) return
    this._handleMessage(message)
  }

  // stdio 下服务端反向请求无法处理，回 -32601；HTTP/SSE 下直接忽略
  _replyUnsupported(message) {
    if (this.type !== 'stdio') return false
    if (message.id === undefined || typeof message.method !== 'string') return false
    if (message.result !== undefined || message.error !== undefined) return false
    this.child?.stdin.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: message.id,
        error: { code: -32601, message: `Unsupported method: ${message.method}` }
      })}\n`,
      'utf8'
    )
    return true
  }

  _handleMessage(message) {
    if (!message || typeof message !== 'object') return

    if (message.id !== undefined && (message.result !== undefined || message.error !== undefined)) {
      const entry = this.pending.get(message.id)
      if (!entry) return
      this.pending.delete(message.id)
      clearTimeout(entry.timer)
      if (message.error) {
        entry.reject(new Error(trimError(message.error)))
      } else {
        entry.resolve(message.result)
      }
      return
    }

    if (message.method === 'notifications/tools/list_changed') {
      if (typeof this.onToolsChanged === 'function') this.onToolsChanged()
    }
  }

  _handleExit(code, signal) {
    const wasRunning = !this.closed
    this.closed = true
    this.child = null
    const detail = [...this.stderrTail].reverse().find((line) => /^error\b/i.test(line)) || this.stderrTail.at(-1)
    const message = detail
      ? t('MCP 服务已退出（code={p0}，signal={p1}）：{p2}', {
          p0: code ?? '-',
          p1: signal || '-',
          p2: detail
        })
      : t('MCP 服务已退出（code={p0}，signal={p1}）', { p0: code ?? '-', p1: signal || '-' })
    this._rejectPending(new Error(message))
    if (wasRunning) {
      log.warn(`MCP 服务 ${this.server.name} 意外退出（code=${code ?? '-'}，signal=${signal || '-'}）`)
      if (typeof this.onToolsChanged === 'function') this.onToolsChanged()
      if (typeof this.onExit === 'function') this.onExit({ code, signal })
    }
  }
}

class McpManager {
  constructor() {
    this.entries = new Map()
    this.toolIndex = new Map()
    this.reloading = null
  }

  async reload(rawServers) {
    if (this.reloading) await this.reloading.catch(() => {})
    this.reloading = this._reload(rawServers)
    try {
      return await this.reloading
    } finally {
      this.reloading = null
    }
  }

  async _reload(rawServers) {
    this._stopAll()
    const servers = normalizeMcpServers(rawServers)
    const enabled = servers.filter((server) => server.enabled)

    await Promise.all(enabled.map((server) => this._startEntry(server)))

    for (const server of servers) {
      if (server.enabled) continue
      this.entries.set(server.name, {
        config: server,
        status: 'disabled',
        error: '',
        tools: [],
        client: null,
        reconnectAttempt: 0,
        reconnectTimer: null
      })
    }

    return this.getStatus()
  }

  async _startEntry(server) {
    const entry = {
      config: server,
      status: 'starting',
      error: '',
      tools: [],
      client: null,
      reconnectAttempt: 0,
      reconnectTimer: null
    }
    this.entries.set(server.name, entry)
    await this._connectEntry(entry)
  }

  async _connectEntry(entry) {
    const server = entry.config
    const client = new McpClient(server)
    entry.client = client
    client.onToolsChanged = () => {
      this._refreshTools(entry).catch((error) => {
        log.warn(`MCP ${server.name} 刷新工具失败: ${trimError(error)}`)
      })
    }
    client.onExit = (info) => {
      // 初始化完成前的退出由 start() 的失败路径处理，避免启动失败被当成断线重连
      if (client.started) this._handleUnexpectedExit(entry, client, info?.reason)
    }
    try {
      const tools = await client.start()
      if (entry.client !== client || this.entries.get(server.name) !== entry) return
      entry.tools = this._normalizeTools(server.name, tools)
      entry.status = 'ready'
      entry.error = ''
      entry.reconnectAttempt = 0
      this._reindex()
    } catch (error) {
      if (entry.client !== client || this.entries.get(server.name) !== entry) return
      entry.client = null
      entry.tools = []
      client.stop()
      this._reindex()
      entry.error = trimError(error)
      log.warn(`MCP 服务 ${server.name} 启动失败: ${entry.error}`)
      if (entry.reconnectAttempt > 0) this._scheduleReconnect(entry)
      else entry.status = 'error'
    }
  }

  _handleUnexpectedExit(entry, client, reason) {
    if (this.entries.get(entry.config.name) !== entry || entry.client !== client) return
    entry.client = null
    entry.tools = []
    this._reindex()
    log.warn(`MCP 服务 ${entry.config.name} 意外退出${reason ? `：${reason}` : ''}`)
    if (!entry.config.enabled) {
      entry.status = 'error'
      entry.error = t('MCP 服务已退出')
      return
    }
    this._scheduleReconnect(entry)
  }

  _scheduleReconnect(entry) {
    if (entry.reconnectAttempt >= MAX_RECONNECT_ATTEMPTS) {
      entry.status = 'error'
      entry.error = t('MCP 服务已退出，重连 {count} 次仍失败', { count: MAX_RECONNECT_ATTEMPTS })
      return
    }
    entry.reconnectAttempt += 1
    const delay = RECONNECT_BASE_DELAY * 2 ** (entry.reconnectAttempt - 1)
    entry.status = 'reconnecting'
    entry.error = t('连接中断，{seconds} 秒后重连（第 {attempt} 次）', {
      seconds: Math.round(delay / 1000),
      attempt: entry.reconnectAttempt
    })
    entry.reconnectTimer = setTimeout(() => {
      entry.reconnectTimer = null
      if (this.entries.get(entry.config.name) !== entry) return
      this._connectEntry(entry).catch((error) => {
        log.warn(`MCP ${entry.config.name} 重连失败: ${trimError(error)}`)
      })
    }, delay)
    if (typeof entry.reconnectTimer.unref === 'function') entry.reconnectTimer.unref()
  }

  _normalizeTools(serverName, rawTools) {
    const tools = []
    const seen = new Set()
    for (const raw of rawTools) {
      const toolName = typeof raw?.name === 'string' ? raw.name.trim() : ''
      if (!toolName) continue

      const fullName = buildMcpToolName(serverName, toolName)
      if (seen.has(fullName)) continue
      seen.add(fullName)

      const schema =
        raw.inputSchema && typeof raw.inputSchema === 'object' && !Array.isArray(raw.inputSchema)
          ? raw.inputSchema
          : { type: 'object', properties: {} }

      tools.push({
        fullName,
        serverName,
        toolName,
        description: typeof raw.description === 'string' ? raw.description.trim() : '',
        parameters: schema,
        readOnly: raw.annotations?.readOnlyHint === true
      })
    }
    return tools
  }

  _reindex() {
    const index = new Map()
    for (const entry of this.entries.values()) {
      if (entry.status !== 'ready') continue
      for (const tool of entry.tools) index.set(tool.fullName, tool)
    }
    this.toolIndex = index
  }

  async _refreshTools(entry) {
    if (!entry?.client || entry.status !== 'ready') return

    const result = await entry.client.request('tools/list', {})
    if (this.entries.get(entry.config.name) !== entry) return
    entry.tools = this._normalizeTools(entry.config.name, Array.isArray(result?.tools) ? result.tools : [])
    this._reindex()
  }

  getToolDefinitions() {
    return Array.from(this.toolIndex.values()).map((tool) => {
      const suffix = tool.description ? `：${tool.description}` : ''
      return {
        type: 'function',
        function: {
          name: tool.fullName,
          description: `[MCP:${tool.serverName}] ${tool.toolName}${suffix}`.slice(0, 1024),
          parameters: tool.parameters
        }
      }
    })
  }

  getSkill(name) {
    const tool = this.toolIndex.get(name)
    if (!tool) return null
    return {
      name: tool.fullName,
      description: `[MCP:${tool.serverName}] ${tool.description || tool.toolName}`,
      parameters: tool.parameters,
      type: 'mcp',
      mcp: { server: tool.serverName, tool: tool.toolName }
    }
  }

  async callTool(name, args) {
    const tool = this.toolIndex.get(name)
    if (!tool) {
      const parsed = parseMcpToolName(name)
      const serverName = parsed?.server || ''
      const entry = serverName ? this.entries.get(serverName) : null
      const detail = entry?.error ? `：${entry.error}` : ''
      return { success: false, error: t('MCP 工具 {p0} 不可用{p1}', { p0: name, p1: detail }) }
    }

    const entry = this.entries.get(tool.serverName)
    if (!entry?.client || entry.status !== 'ready') {
      return { success: false, error: t('MCP 服务 {p0} 未连接', { p0: tool.serverName }) }
    }

    const startedAt = Date.now()
    try {
      const result = await entry.client.callTool(tool.toolName, args || {})
      const pieces = Array.isArray(result?.content) ? result.content : []
      const texts = pieces
        .filter((piece) => piece?.type === 'text' && typeof piece.text === 'string')
        .map((piece) => piece.text)
      const others = pieces
        .filter((piece) => piece?.type && piece.type !== 'text')
        .map((piece) => `[${piece.type} 内容]`)
      let content = [...texts, ...others].filter(Boolean).join('\n')

      if (!content && result?.structuredContent) content = JSON.stringify(result.structuredContent)
      if (!content) content = t('(MCP 工具未返回内容)')

      if (result?.isError) {
        recordMcpToolCall({
          server: tool.serverName,
          tool: tool.toolName,
          status: 'error',
          durationMs: Date.now() - startedAt,
          args,
          error: content
        })
        return { success: false, error: content, metadata: { server: tool.serverName, tool: tool.toolName } }
      }

      recordMcpToolCall({
        server: tool.serverName,
        tool: tool.toolName,
        status: 'ok',
        durationMs: Date.now() - startedAt,
        args
      })
      return {
        success: true,
        content,
        metadata: { server: tool.serverName, tool: tool.toolName }
      }
    } catch (error) {
      recordMcpToolCall({
        server: tool.serverName,
        tool: tool.toolName,
        status: 'error',
        durationMs: Date.now() - startedAt,
        args,
        error: trimError(error)
      })
      return {
        success: false,
        error: trimError(error),
        metadata: { server: tool.serverName, tool: tool.toolName }
      }
    }
  }

  getStatus() {
    return Array.from(this.entries.values()).map((entry) => ({
      name: entry.config.name,
      type: entry.config.type || 'stdio',
      command: entry.config.command,
      args: entry.config.args,
      url: entry.config.url || '',
      enabled: entry.config.enabled,
      status: entry.status,
      error: entry.error,
      toolCount: entry.tools.length,
      tools: entry.tools.map((tool) => ({
        name: tool.toolName,
        description: tool.description,
        readOnly: tool.readOnly
      }))
    }))
  }

  stopAll() {
    this._stopAll()
  }

  _stopAll() {
    for (const entry of this.entries.values()) {
      if (entry.reconnectTimer) clearTimeout(entry.reconnectTimer)
      entry.client?.stop()
    }
    this.entries.clear()
    this.toolIndex = new Map()
  }
}

const manager = new McpManager()

export async function initMcp(servers) {
  const source = servers === undefined ? getConfig().extensions?.mcp_servers : servers
  return await manager.reload(source)
}

export async function reloadMcpFromConfig() {
  return await initMcp()
}

export async function testMcpServer(rawServer) {
  const [server] = normalizeMcpServers([{ ...rawServer, enabled: true }])
  if (!server) {
    return {
      success: false,
      error: t('MCP 配置无效：服务名仅允许小写字母、数字和连字符；stdio 需要启动命令，HTTP/SSE 需要 http(s) 地址')
    }
  }

  const client = new McpClient(server)
  try {
    const tools = await client.start()
    return {
      success: true,
      toolCount: tools.length,
      tools: tools.map((tool) => tool.name).slice(0, 20)
    }
  } catch (error) {
    return { success: false, error: trimError(error) }
  } finally {
    client.stop()
  }
}

export function stopMcp() {
  manager.stopAll()
}

export function getMcpStatus() {
  return manager.getStatus()
}

export function getMcpToolDefinitions() {
  return manager.getToolDefinitions()
}

export function getMcpSkill(name) {
  return manager.getSkill(name)
}

export async function callMcpTool(name, args) {
  return await manager.callTool(name, args)
}

// 供邮件模板发送使用：只在已连接、已启用的 MCP 工具里挑选
export function findMailSendTool() {
  return pickMailSendTool(Array.from(manager.toolIndex.values()))
}

// 供邮件模板存草稿使用：仅挑选具备草稿写入语义的 MCP 工具
export function findMailDraftTool() {
  return pickMailDraftTool(Array.from(manager.toolIndex.values()))
}

export function getMcpAuditLog(options) {
  return getAuditLog(options)
}

export function clearMcpAuditLog() {
  return clearAuditLog()
}

export { isMcpToolName }
