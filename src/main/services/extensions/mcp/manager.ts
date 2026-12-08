// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { t } from '../../i18n'
import { log } from '../../../utils'
import { normalizeMcpServers, parseMcpToolName } from '../../../../shared/mcp'
import { MAX_RECONNECT_ATTEMPTS, RECONNECT_BASE_DELAY } from './constants'
import { trimError } from './errors'
import { McpClient } from './client'
import { buildToolDefinitions, buildToolSkill, normalizeTools } from './tools'
import { recordMcpToolCall } from './audit'

class McpManager {
  [key: string]: any
  [key: string]: any

  constructor() {
    this.entries = new Map<any, any>()
    this.toolIndex = new Map<any, any>()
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
      entry.tools = normalizeTools(server.name, tools)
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

  _reindex() {
    const index = new Map<any, any>()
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
    entry.tools = normalizeTools(entry.config.name, Array.isArray(result?.tools) ? result.tools : [])
    this._reindex()
  }

  getToolDefinitions() {
    return buildToolDefinitions(Array.from(this.toolIndex.values()))
  }

  getSkill(name) {
    const tool = this.toolIndex.get(name)
    if (!tool) return null
    return buildToolSkill(tool)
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
    this.toolIndex = new Map<any, any>()
  }
}

export const manager = new McpManager()
