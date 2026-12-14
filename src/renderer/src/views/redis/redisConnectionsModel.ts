import { normalizeRedisConnection } from '@shared/redisClient'

/**
 * 主进程会话按名称常驻，离开页面不断开；重新进入页面时以存活会话快照为准恢复在线状态。
 * 接口不可用（返回失败）时退回渲染层上一份状态，保持 Web 预览行为不变。
 */
export function buildLiveSessionMap(result, previous: any[] = []): Map<string, any> {
  const map = new Map<string, any>()
  if (result?.success === true) {
    for (const item of Array.isArray(result.sessions) ? result.sessions : []) {
      const name = typeof item?.name === 'string' ? item.name : ''
      if (!name) continue
      map.set(name, { name, db: typeof item.db === 'number' && Number.isFinite(item.db) ? item.db : 0 })
    }
    return map
  }
  for (const item of Array.isArray(previous) ? previous : []) {
    if (item?.active && typeof item.name === 'string' && item.name) map.set(item.name, { name: item.name })
  }
  return map
}

export function applyLiveSessions(saved: any[], liveMap: Map<string, any>) {
  return (Array.isArray(saved) ? saved : []).map((item) => ({
    ...normalizeRedisConnection(item),
    active: liveMap.has(item.name)
  }))
}

/** 存活会话记录的当前库优先于配置里的默认库，避免回到页面时把连接切回旧的 db */
export function resolveLiveDb(liveMap: Map<string, any>, name): number | null {
  const db = liveMap?.get?.(name)?.db
  return typeof db === 'number' && Number.isFinite(db) ? db : null
}
