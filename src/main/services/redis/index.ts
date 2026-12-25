import { BrowserWindow } from 'electron'
import Redis from 'ioredis'
import { log } from '../../utils'
import { t } from '../i18n'
import { createSshTunnel } from '../database/sshTunnel'
import { IPC_EVENTS } from '../../../shared/ipc'
import {
  REDIS_VALUE_PAGE_SIZE,
  buildRedisScanArgs,
  isRedisReadCommand,
  normalizeRedisConnectTimeout,
  splitRedisCommandLine
} from '../../../shared/redisClient'
import { normalizeRedisReply, parseRedisInfo } from './reply'

const STRING_VIEW_LIMIT = 1024 * 1024
const COMMAND_TIMEOUT_MS = 30000

const sessions = new Map<string, any>()
const subscribers = new Map<string, any>()

function buildClientOptions(connection, host, port) {
  const options: any = {
    host,
    port,
    db: connection.db ?? 0,
    connectTimeout: normalizeRedisConnectTimeout(connection.connectTimeout) * 1000,
    commandTimeout: COMMAND_TIMEOUT_MS,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    // 首次连接不重试，失败立即返回；连上后再放开有限重连，避免后台无限拨号
    retryStrategy: () => null,
    lazyConnect: true
  }
  if (connection.username) options.username = connection.username
  if (connection.password) options.password = connection.password
  if (connection.tls?.enabled) {
    options.tls = connection.tls.verify === false ? { rejectUnauthorized: false } : {}
  }
  return options
}

function broadcastState(name, connected, db) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(IPC_EVENTS.redisStateChanged, { name, connected, db })
  }
}

// ioredis 首次 connect() 在失败时不一定 reject，这里以事件 + 超时为准
function connectClient(client, timeoutMs) {
  return new Promise<void>((resolve, reject) => {
    let settled = false
    const finish = (error?) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      client.off('ready', onReady)
      client.off('error', onError)
      client.off('end', onEnd)
      if (error) reject(error)
      else resolve()
    }
    const onReady = () => finish()
    const onError = (error) => finish(error instanceof Error ? error : new Error(String(error)))
    const onEnd = () => finish(new Error(t('连接已关闭')))
    const timer = setTimeout(() => finish(new Error(t('连接超时'))), timeoutMs)
    client.once('ready', onReady)
    client.once('error', onError)
    client.once('end', onEnd)
    client.connect().catch(() => {})
  })
}

async function openClient(connection, db) {
  let host = connection.host
  let port = connection.port
  let tunnel = null
  if (connection.ssh?.enabled) {
    tunnel = await createSshTunnel(`redis:${connection.name}`, connection)
    host = '127.0.0.1'
    port = tunnel.localPort
  }
  const options = buildClientOptions(connection, host, port)
  const client = new Redis(options)
  client.on('error', (error) => {
    log.warn(`Redis 连接错误 [${connection.name}]:`, error?.message || error)
  })
  try {
    const timeoutMs = options.connectTimeout + 3000
    await connectClient(client, timeoutMs)
    if (typeof db === 'number' && db !== (connection.db ?? 0)) {
      await client.select(db)
      client.options.db = db
    }
    client.options.retryStrategy = (times) => (times > 10 ? null : Math.min(times * 250, 2000))
  } catch (error) {
    client.disconnect()
    if (tunnel) tunnel.close()
    throw new Error(`${t('连接失败')}: ${error?.message || error}`, { cause: error })
  }
  return { client, tunnel, db: typeof db === 'number' ? db : (connection.db ?? 0) }
}

export async function ensureRedisSession(connection, db?) {
  if (!connection?.name) throw new Error(t('Redis 连接缺少名称'))
  let session = sessions.get(connection.name)
  if (session && (session.client.status === 'end' || session.client.status === 'close')) {
    sessions.delete(connection.name)
    if (session.tunnel) session.tunnel.close()
    session = null
  }
  if (session) {
    const targetDb = typeof db === 'number' ? db : session.db
    if (targetDb !== session.db) {
      await session.client.select(targetDb)
      session.client.options.db = targetDb
      session.db = targetDb
    }
    return session
  }
  session = await openClient(connection, db)
  session.name = connection.name
  session.config = { ...connection }
  sessions.set(connection.name, session)
  broadcastState(connection.name, true, session.db)
  log.info(`Redis 已连接: ${connection.name} -> ${connection.host}:${connection.port}/${session.db}`)
  return session
}

export async function testRedisConnection(connection) {
  let client = null
  let tunnel = null
  try {
    let host = connection.host
    let port = connection.port
    if (connection.ssh?.enabled) {
      tunnel = await createSshTunnel(`__test__:redis:${Date.now()}`, connection)
      host = '127.0.0.1'
      port = tunnel.localPort
    }
    const options = buildClientOptions(connection, host, port)
    options.commandTimeout = 10000
    client = new Redis(options)
    client.on('error', () => {})
    await connectClient(client, options.connectTimeout + 3000)
    const pong = await client.ping()
    return { success: true, message: pong === 'PONG' ? t('连接成功') : String(pong) }
  } catch (error) {
    return { success: false, error: error?.message || t('连接失败') }
  } finally {
    if (client) client.disconnect()
    if (tunnel) tunnel.close()
  }
}

export async function connectRedis(connection, db?) {
  const session = await ensureRedisSession(connection, db)
  await session.client.ping()
  return { success: true, name: connection.name, db: session.db, readOnly: connection.readOnly === true }
}

export async function disconnectRedis(name) {
  closeSubscribersByName(name)
  const session = sessions.get(name)
  if (!session) return { success: true }
  sessions.delete(name)
  try {
    session.client.disconnect()
  } catch (error) {
    log.warn(`关闭 Redis 连接失败 [${name}]:`, error?.message)
  }
  if (session.tunnel) session.tunnel.close()
  broadcastState(name, false, session.db)
  log.info(`Redis 连接已关闭: ${name}`)
  return { success: true }
}

export async function closeAllRedisSessions() {
  for (const key of [...subscribers.keys()]) closeSubscriber(key)
  for (const name of [...sessions.keys()]) {
    const session = sessions.get(name)
    sessions.delete(name)
    try {
      session.client.disconnect()
    } catch {
      // ignore
    }
    if (session.tunnel) session.tunnel.close()
  }
}

/** 存活会话快照：渲染层重新进入页面时据此恢复在线状态与当前库 */
export function listRedisSessions() {
  const list = []
  for (const [name, session] of sessions.entries()) {
    const status = session?.client?.status
    if (status === 'end' || status === 'close') continue
    list.push({ name, db: typeof session.db === 'number' ? session.db : 0 })
  }
  return { success: true, sessions: list }
}

async function safeCall(client, ...args) {
  try {
    return await client.call(...args)
  } catch {
    return null
  }
}

export async function scanRedisKeys(connection, { cursor = '0', pattern = '', type = '', count, db }: any = {}) {
  const session = await ensureRedisSession(connection, db)
  const client = session.client
  const reply = await client.call(...buildRedisScanArgs({ cursor, pattern, type, count }))
  const nextCursor = String(reply?.[0] ?? '0')
  const keys = Array.isArray(reply?.[1]) ? reply[1].map((item) => String(item)) : []
  let items = []
  if (keys.length) {
    const pipeline = client.pipeline()
    for (const key of keys) pipeline.type(key)
    const results = await pipeline.exec()
    items = keys.map((key, index) => {
      const entry = results?.[index]
      const keyType = entry && !entry[0] ? String(entry[1] ?? 'none') : 'unknown'
      return { key, type: keyType }
    })
  }
  return { success: true, cursor: nextCursor, items }
}

export async function runRedisCommand(connection, { command = '', db }: any = {}) {
  const args = splitRedisCommandLine(command)
  if (args.length === 0) throw new Error(t('命令不能为空'))
  if (connection.readOnly && !isRedisReadCommand(args)) {
    throw new Error(t('只读连接禁止执行写命令'))
  }
  const session = await ensureRedisSession(connection, db)
  const startedAt = Date.now()
  const reply = await session.client.call(args[0], ...args.slice(1))
  return {
    success: true,
    elapsedMs: Date.now() - startedAt,
    reply: normalizeRedisReply(reply)
  }
}

export async function getRedisKeyInfo(connection, key, db?) {
  if (!key) throw new Error(t('键名不能为空'))
  const session = await ensureRedisSession(connection, db)
  const client = session.client
  const type = String(await client.type(key))
  if (type === 'none') return { success: true, key, type, exists: false }
  const [ttl, encoding, memory] = await Promise.all([
    safeCall(client, 'PTTL', key),
    safeCall(client, 'OBJECT', 'ENCODING', key),
    safeCall(client, 'MEMORY', 'USAGE', key)
  ])
  let length = null
  if (type === 'string') length = await safeCall(client, 'STRLEN', key)
  else if (type === 'list') length = await safeCall(client, 'LLEN', key)
  else if (type === 'hash') length = await safeCall(client, 'HLEN', key)
  else if (type === 'set') length = await safeCall(client, 'SCARD', key)
  else if (type === 'zset') length = await safeCall(client, 'ZCARD', key)
  else if (type === 'stream') length = await safeCall(client, 'XLEN', key)
  return {
    success: true,
    key,
    type,
    exists: true,
    ttl: ttl === null ? null : Number(ttl),
    encoding: encoding === null ? null : String(encoding),
    memory: memory === null ? null : Number(memory),
    length: length === null ? null : Number(length)
  }
}

function scanMatchArgs(match) {
  const pattern = String(match || '').trim()
  return pattern && pattern !== '*' ? ['MATCH', pattern] : []
}

function clampPageSize(count) {
  const num = Math.trunc(Number(count))
  if (!Number.isFinite(num) || num <= 0) return REDIS_VALUE_PAGE_SIZE
  return Math.min(Math.max(num, 10), 1000)
}

async function readStringValue(client, key) {
  const length = Number(await client.strlen(key))
  if (length > STRING_VIEW_LIMIT) {
    const partial = await client.getrange(key, 0, STRING_VIEW_LIMIT - 1)
    return { total: length, truncated: true, items: [{ value: String(partial ?? '') }] }
  }
  const value = await client.get(key)
  return { total: length, truncated: false, items: [{ value: String(value ?? '') }] }
}

export async function getRedisValuePage(connection, { key = '', cursor = '0', count, match = '', db }: any = {}) {
  if (!key) throw new Error(t('键名不能为空'))
  const session = await ensureRedisSession(connection, db)
  const client = session.client
  const type = String(await client.type(key))
  if (type === 'none') throw new Error(t('键不存在'))
  const pageSize = clampPageSize(count)

  if (type === 'string') {
    const page = await readStringValue(client, key)
    return { success: true, type, cursor: '0', ...page }
  }

  if (type === 'list') {
    const total = Number(await client.llen(key))
    const start = Math.max(0, Number(cursor) || 0)
    const items = start >= total ? [] : await client.lrange(key, start, start + pageSize - 1)
    const nextStart = start + items.length
    return {
      success: true,
      type,
      total,
      cursor: nextStart < total ? String(nextStart) : '0',
      items: items.map((value, index) => ({ index: start + index, value: String(value) }))
    }
  }

  if (type === 'hash') {
    const total = Number(await client.hlen(key))
    const reply = await client.call(
      'HSCAN',
      key,
      String(cursor || '0'),
      ...scanMatchArgs(match),
      'COUNT',
      String(pageSize)
    )
    const flat = Array.isArray(reply?.[1]) ? reply[1] : []
    const items = []
    for (let index = 0; index + 1 < flat.length; index += 2) {
      items.push({ field: String(flat[index]), value: String(flat[index + 1]) })
    }
    return { success: true, type, total, cursor: String(reply?.[0] ?? '0'), items }
  }

  if (type === 'set') {
    const total = Number(await client.scard(key))
    const reply = await client.call(
      'SSCAN',
      key,
      String(cursor || '0'),
      ...scanMatchArgs(match),
      'COUNT',
      String(pageSize)
    )
    const flat = Array.isArray(reply?.[1]) ? reply[1] : []
    return {
      success: true,
      type,
      total,
      cursor: String(reply?.[0] ?? '0'),
      items: flat.map((value) => ({ value: String(value) }))
    }
  }

  if (type === 'zset') {
    const total = Number(await client.zcard(key))
    const reply = await client.call(
      'ZSCAN',
      key,
      String(cursor || '0'),
      ...scanMatchArgs(match),
      'COUNT',
      String(pageSize)
    )
    const flat = Array.isArray(reply?.[1]) ? reply[1] : []
    const items = []
    for (let index = 0; index + 1 < flat.length; index += 2) {
      items.push({ value: String(flat[index]), score: String(flat[index + 1]) })
    }
    return { success: true, type, total, cursor: String(reply?.[0] ?? '0'), items }
  }

  if (type === 'stream') {
    const total = Number(await client.xlen(key))
    const start = cursor ? `(${cursor}` : '-'
    const entries = await client.xrange(key, start, '+', 'COUNT', String(pageSize))
    const items = (Array.isArray(entries) ? entries : []).map(([id, fields]) => {
      const pairs = []
      const list = Array.isArray(fields) ? fields : []
      for (let index = 0; index + 1 < list.length; index += 2) {
        pairs.push({ field: String(list[index]), value: String(list[index + 1]) })
      }
      return { id: String(id), fields: pairs }
    })
    const lastId = items.length ? items[items.length - 1].id : ''
    return {
      success: true,
      type,
      total,
      cursor: items.length === pageSize && lastId ? lastId : '0',
      items
    }
  }

  throw new Error(t('不支持的键类型: {type}', { type }))
}

export async function mutateRedis(connection, payload = {}) {
  const { key, action, field, value, index, score, ttl, newKey, db } = payload as any
  if (connection.readOnly) throw new Error(t('只读连接禁止修改数据'))
  if (!action) throw new Error(t('缺少操作类型'))
  if (!key) throw new Error(t('键名不能为空'))
  const session = await ensureRedisSession(connection, db)
  const client = session.client

  switch (action) {
    case 'setString':
      await client.set(key, String(value ?? ''))
      break
    case 'expire':
      await client.expire(key, Math.max(1, Math.trunc(Number(ttl)) || 1))
      break
    case 'persist':
      await client.persist(key)
      break
    case 'rename':
      if (!newKey) throw new Error(t('新键名不能为空'))
      if (!(await client.renamenx(key, String(newKey)))) {
        throw new Error(t('目标键已存在，请更换新键名'))
      }
      break
    case 'deleteKey':
      await client.del(key)
      break
    case 'hashSet':
      if (!field) throw new Error(t('字段名不能为空'))
      await client.hset(key, String(field), String(value ?? ''))
      break
    case 'hashDel':
      await client.hdel(key, String(field))
      break
    case 'listSet':
      await client.lset(key, Number(index), String(value ?? ''))
      break
    case 'listPushLeft':
      await client.lpush(key, String(value ?? ''))
      break
    case 'listPushRight':
      await client.rpush(key, String(value ?? ''))
      break
    case 'listRemove': {
      const sentinel = `__ntb_removed_${Date.now()}`
      await client.multi().lset(key, Number(index), sentinel).lrem(key, 1, sentinel).exec()
      break
    }
    case 'setAdd':
      await client.sadd(key, String(value ?? ''))
      break
    case 'setRemove':
      await client.srem(key, String(value ?? ''))
      break
    case 'zsetAdd':
      await client.zadd(key, String(Number(score) || 0), String(value ?? ''))
      break
    case 'zsetRemove':
      await client.zrem(key, String(value ?? ''))
      break
    default:
      throw new Error(t('不支持的操作: {action}', { action }))
  }
  return { success: true }
}

function subscriberKey(wcId, name) {
  return `${wcId}\u0000${name}`
}

function closeSubscriber(key) {
  const entry = subscribers.get(key)
  if (!entry) return
  subscribers.delete(key)
  try {
    entry.client.disconnect()
  } catch {
    // ignore
  }
}

function closeSubscribersByName(name) {
  for (const [key, entry] of [...subscribers.entries()]) {
    if (entry.name === name) closeSubscriber(key)
  }
}

export function closeSubscribersForWebContents(wcId) {
  for (const [key, entry] of [...subscribers.entries()]) {
    if (entry.wcId === wcId) closeSubscriber(key)
  }
}

async function ensureSubscriber(wc, connection, session) {
  const key = subscriberKey(wc.id, connection.name)
  let entry = subscribers.get(key)
  if (entry) return entry
  const sub = session.client.duplicate()
  await sub.connect()
  entry = { client: sub, name: connection.name, wcId: wc.id, channels: new Set(), patterns: new Set() }
  sub.on('message', (channel, message) => {
    if (wc.isDestroyed()) return
    wc.send(IPC_EVENTS.redisMessage, {
      name: connection.name,
      channel: String(channel),
      message: String(message),
      pattern: '',
      at: Date.now()
    })
  })
  sub.on('pmessage', (pattern, channel, message) => {
    if (wc.isDestroyed()) return
    wc.send(IPC_EVENTS.redisMessage, {
      name: connection.name,
      channel: String(channel),
      message: String(message),
      pattern: String(pattern),
      at: Date.now()
    })
  })
  subscribers.set(key, entry)
  return entry
}

export async function redisPubsub(wc, connection, { action, channel = '', message = '', db }: any = {}) {
  if (!channel) throw new Error(t('频道不能为空'))
  const session = await ensureRedisSession(connection, db)
  if (action === 'publish') {
    if (connection.readOnly) throw new Error(t('只读连接禁止发布消息'))
    const receivers = await session.client.publish(String(channel), String(message))
    return { success: true, receivers: Number(receivers) }
  }
  if (action === 'subscribe' || action === 'psubscribe') {
    const entry = await ensureSubscriber(wc, connection, session)
    if (action === 'subscribe') {
      if (entry.channels.has(channel)) return { success: true }
      await entry.client.subscribe(channel)
      entry.channels.add(channel)
    } else {
      if (entry.patterns.has(channel)) return { success: true }
      await entry.client.psubscribe(channel)
      entry.patterns.add(channel)
    }
    return { success: true }
  }
  if (action === 'unsubscribe' || action === 'punsubscribe') {
    const key = subscriberKey(wc.id, connection.name)
    const entry = subscribers.get(key)
    if (!entry) return { success: true }
    if (action === 'unsubscribe') {
      await entry.client.unsubscribe(channel)
      entry.channels.delete(channel)
    } else {
      await entry.client.punsubscribe(channel)
      entry.patterns.delete(channel)
    }
    if (entry.channels.size === 0 && entry.patterns.size === 0) closeSubscriber(key)
    return { success: true }
  }
  throw new Error(t('不支持的订阅操作: {action}', { action }))
}

export async function getRedisServerInfo(connection, { db }: any = {}) {
  const session = await ensureRedisSession(connection, db)
  const client = session.client
  const [info, dbSize] = await Promise.all([client.info(), client.dbsize()])
  return {
    success: true,
    info: String(info ?? ''),
    sections: parseRedisInfo(info),
    dbSize: Number(dbSize) || 0,
    db: session.db
  }
}
