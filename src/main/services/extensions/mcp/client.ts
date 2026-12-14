import { spawn } from 'node:child_process'
import { t } from '../../i18n'
import { log } from '../../../utils'
import { netFetch } from '../../network'
import {
  CALL_TIMEOUT,
  CLIENT_INFO,
  MAX_BUFFER_SIZE,
  MAX_TOOLS_PER_SERVER,
  PROTOCOL_VERSION,
  REQUEST_TIMEOUT
} from './constants'
import { httpStatusError, missingResponseError, timeoutError, trimError } from './errors'
import { parseJson, resolveMcpEndpointUrl } from './protocol'
import { readEventStream } from './sse'
import { spawnServer } from './stdio'

export class McpClient {
  [key: string]: any

  constructor(server) {
    this.server = server
    this.type = server.type === 'http' || server.type === 'sse' ? server.type : 'stdio'
    this.child = null
    this.buffer = ''
    this.nextId = 1
    this.pending = new Map<any, any>()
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

    const init: any = await this.request('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: CLIENT_INFO
    })
    this.protocolVersion = typeof init?.protocolVersion === 'string' ? init.protocolVersion : PROTOCOL_VERSION
    this.notify('notifications/initialized', {})

    const tools: any[] = []
    let cursor = ''
    for (let page = 0; page < 10; page += 1) {
      const result: any = await this.request('tools/list', cursor ? { cursor } : {})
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
    const child: any = await spawnServer(this.server)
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
    this._killChildTree(child)
  }

  _killChildTree(child) {
    const pid = Number(child?.pid)
    if (!Number.isFinite(pid) || pid <= 0) return
    try {
      if (process.platform === 'win32') {
        const killer = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore'
        })
        killer.on('error', () => {
          try {
            child.kill()
          } catch (error) {
            log.debug(`MCP ${this.server.name} 停止失败: ${error.message}`)
          }
        })
        return
      }
      try {
        process.kill(-pid, 'SIGTERM')
      } catch {
        child.kill('SIGTERM')
      }
      const timer = setTimeout(() => {
        try {
          process.kill(-pid, 'SIGKILL')
        } catch {
          // 进程组已退出
        }
      }, 1500)
      timer.unref?.()
      child.once?.('exit', () => clearTimeout(timer))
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
