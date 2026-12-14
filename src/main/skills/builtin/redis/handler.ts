import { getConfig } from '../../../services/config/index.js'
import {
  getRedisKeyInfo,
  getRedisServerInfo,
  getRedisValuePage,
  listRedisSessions,
  runRedisCommand,
  scanRedisKeys
} from '../../../services/redis/index.js'
import { buildToolGuide } from '../../../../shared/toolLinks.js'

const MAX_CONTENT_CHARS = 6000

function trimText(value, limit = 512) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : ''
}

function clip(text) {
  const source = String(text ?? '')
  return source.length > MAX_CONTENT_CHARS ? `${source.slice(0, MAX_CONTENT_CHARS)}\n…（已截断）` : source
}

function readConfig(context) {
  if (typeof context?.getConfig === 'function') return context.getConfig()
  if (context?.config) return context.config
  try {
    return getConfig()
  } catch {
    return null
  }
}

function resolveConnection(context, name) {
  const connections = readConfig(context)?.redis?.connections || []
  const connection = connections.find((item) => item.name === name)
  return connection || null
}

function buildGuide(params, label) {
  const draft: any = {}
  const name = trimText(params?.connection_name || params?.name, 200)
  if (name) draft.name = name
  const host = trimText(params?.host, 200)
  if (host) draft.host = host
  const port = Math.trunc(Number(params?.port))
  if (Number.isFinite(port) && port >= 1 && port <= 65535) draft.port = port
  const username = trimText(params?.username, 200)
  if (username) draft.username = username
  const db = Math.trunc(Number(params?.db))
  if (Number.isFinite(db) && db >= 0 && db <= 255) draft.db = db
  if (typeof params?.read_only === 'boolean') draft.readOnly = params.read_only
  return buildToolGuide('redis', draft, label)
}

function missingConnection(params, name) {
  const guide = buildGuide(params, '打开 Redis 连接配置并预填草稿')
  return {
    success: false,
    error: name ? `Redis 连接 "${name}" 不存在` : '请指定 connection_name（可先调用 connections 查看）',
    metadata: { guide }
  }
}

export default async function handler(params, context) {
  const action = String(params?.action || '').trim()
  context?.log?.debug?.(`执行 redis Skill: action=${action}`)

  try {
    if (action === 'connections') {
      const config = readConfig(context)
      const connections = config?.redis?.connections || []
      const live = listRedisSessions()
      const activeByName = new Map((live?.sessions || []).map((item) => [item.name, item]))
      const list = connections.map((connection) => ({
        name: connection.name,
        group: connection.group || '',
        host: connection.host,
        port: connection.port,
        db: connection.db ?? 0,
        readOnly: connection.readOnly === true,
        ssh: connection.ssh?.enabled === true,
        active: activeByName.has(connection.name)
      }))
      const lines = list.map(
        (item) =>
          `- ${item.name} (${item.host}:${item.port}/${item.db})${item.readOnly ? ' · 只读' : ''}${
            item.active ? ' · 已连接' : ''
          }`
      )
      return {
        success: true,
        content: list.length
          ? `Redis 连接：\n${lines.join('\n')}`
          : '还没有保存 Redis 连接，可使用 guide 动作生成配置链接。',
        metadata: { action, connections: list }
      }
    }

    if (action === 'guide') {
      const guide = buildGuide(params, '打开 Redis 连接配置并预填草稿')
      if (!guide) return { success: false, error: '无法生成 Redis 连接配置链接' }
      return {
        success: true,
        content: `${guide.label}：${guide.path}`,
        metadata: { action, guide }
      }
    }

    const connectionName = trimText(params?.connection_name, 200)
    const connection = resolveConnection(context, connectionName)
    if (!connection) return missingConnection(params, connectionName)

    if (action === 'scan') {
      const result = await scanRedisKeys(connection, {
        cursor: trimText(params?.cursor, 32) || '0',
        pattern: trimText(params?.pattern, 512),
        type: trimText(params?.type, 32),
        count: params?.count,
        db: params?.db
      })
      const items = result.items || []
      const lines = items.map((item) => `- ${item.key}${item.type && item.type !== 'string' ? ` (${item.type})` : ''}`)
      return {
        success: true,
        content: `连接「${connection.name}」扫描结果：${
          items.length ? `\n${lines.join('\n')}` : '没有匹配的键'
        }\n游标：${result.cursor}`,
        metadata: { action, connection: connection.name, cursor: result.cursor, items }
      }
    }

    if (action === 'get') {
      const key = trimText(params?.key, 512)
      if (!key) return { success: false, error: '请指定要查看的键名 key' }
      const info = await getRedisKeyInfo(connection, key, params?.db)
      if (!info.exists) {
        return {
          success: true,
          content: `键 "${key}" 不存在`,
          metadata: { action, connection: connection.name, key, info }
        }
      }
      let page = null
      if (info.type !== 'none') {
        try {
          page = await getRedisValuePage(connection, { key, count: params?.count || 50, db: params?.db })
        } catch (error) {
          page = { error: error?.message || String(error) }
        }
      }
      const ttlText =
        typeof info.ttl === 'number'
          ? info.ttl < 0
            ? '永不过期'
            : `${Math.max(0, Math.round(info.ttl / 1000))}s`
          : '未知'
      const content = clip(
        [
          `键：${key}`,
          `类型：${info.type}${info.length !== null && info.length !== undefined ? ` · 长度 ${info.length}` : ''}`,
          `TTL：${ttlText}`,
          page?.items ? `值：\n${JSON.stringify(page.items)}` : ''
        ]
          .filter(Boolean)
          .join('\n')
      )
      return {
        success: true,
        content,
        metadata: {
          action,
          connection: connection.name,
          key,
          info,
          type: page?.type,
          cursor: page?.cursor,
          total: page?.total
        }
      }
    }

    if (action === 'info') {
      const result = await getRedisServerInfo(connection, { db: params?.db })
      const sections: any = result.sections || {}
      const server = sections.server || {}
      const clients = sections.clients || {}
      const memory = sections.memory || {}
      const stats = sections.stats || {}
      const lines = [
        `连接：${connection.name}（库 ${result.db}）`,
        `键数量：${result.dbSize}`,
        server.redis_version ? `版本：${server.redis_version}` : '',
        server.redis_mode ? `模式：${server.redis_mode}` : '',
        clients.connected_clients ? `客户端：${clients.connected_clients}` : '',
        memory.used_memory_human ? `内存：${memory.used_memory_human}` : '',
        stats.total_commands_processed ? `已执行命令：${stats.total_commands_processed}` : ''
      ].filter(Boolean)
      return {
        success: true,
        content: lines.join('\n'),
        metadata: {
          action,
          connection: connection.name,
          db: result.db,
          dbSize: result.dbSize,
          server,
          clients,
          memory,
          stats
        }
      }
    }

    if (action === 'command') {
      const command = trimText(params?.command, 2000)
      if (!command) return { success: false, error: '请指定要执行的命令 command' }
      const result = await runRedisCommand(connection, { command, db: params?.db })
      const replyText = typeof result.reply === 'string' ? result.reply : JSON.stringify(result.reply)
      return {
        success: true,
        content: clip(`> ${command}\n${replyText}`),
        metadata: {
          action,
          connection: connection.name,
          command,
          elapsedMs: result.elapsedMs
        }
      }
    }

    return { success: false, error: `未知的操作类型：${action}` }
  } catch (error) {
    return { success: false, error: error?.message || String(error) }
  }
}
