import { REDIS_DB_MAX, normalizeRedisDb } from '@shared/redisClient'

export interface RedisDbNode {
  db: number
}

/** 服务端未上报 `databases` 时按 Redis 默认的 16 库展示 */
export const REDIS_DEFAULT_DB_COUNT = 16

/** INFO `Server` 段的 `databases` 决定实例可用库数（redis.conf 可调，最大 256） */
export function redisDbTotal(sections): number {
  const list = Array.isArray(sections) ? sections : []
  const section = list.find((item) => String(item?.name || '').toLowerCase() === 'server')
  const entry = (section?.entries || []).find(
    (item) =>
      String(item?.key || '')
        .trim()
        .toLowerCase() === 'databases'
  )
  const raw = Number(String(entry?.value ?? '').trim())
  if (!Number.isFinite(raw) || raw < 1) return REDIS_DEFAULT_DB_COUNT
  return Math.min(Math.trunc(raw), REDIS_DB_MAX + 1)
}

/** 侧栏数据库节点：列出当前连接的全部数据库，当前库超出范围时补在末尾 */
export function buildRedisDbNodes({ connected, activeDb, sections }): RedisDbNode[] {
  if (!connected) return []
  const total = redisDbTotal(sections)
  const nodes = Array.from({ length: total }, (_, db) => ({ db }))
  const current = normalizeRedisDb(activeDb)
  return current < total ? nodes : [...nodes, { db: current }]
}

export function redisConnectionMatches(connection, keyword): boolean {
  const value = String(keyword || '')
    .trim()
    .toLowerCase()
  if (!value) return true
  return [connection?.name, connection?.host, String(connection?.port ?? '')].some((field) =>
    String(field || '')
      .toLowerCase()
      .includes(value)
  )
}

export interface RedisGroupSection {
  group: string
  connections: any[]
}

/** 侧栏分组：命名分组按名称排序在前，未分组固定最后；搜索在组内过滤并隐藏空组 */
export function buildRedisGroupSections(connections, keyword = ''): RedisGroupSection[] {
  const buckets = new Map<string, any[]>()
  for (const connection of Array.isArray(connections) ? connections : []) {
    if (!redisConnectionMatches(connection, keyword)) continue
    const group = String(connection?.group || '').trim()
    if (!buckets.has(group)) buckets.set(group, [])
    buckets.get(group).push(connection)
  }
  const named = [...buckets.keys()].filter(Boolean).sort((a, b) => a.localeCompare(b))
  const sections = named.map((group) => ({ group, connections: buckets.get(group) }))
  if (buckets.has('')) sections.push({ group: '', connections: buckets.get('') })
  return sections
}
