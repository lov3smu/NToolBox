// Redis 展示辅助：TTL / 字节 / 应答格式化，纯函数便于单测

export function formatTtl(pttl) {
  if (pttl === null || pttl === undefined) return '—'
  const ms = Number(pttl)
  if (!Number.isFinite(ms)) return '—'
  if (ms === -1) return '-1'
  if (ms === -2) return '已过期'
  if (ms < 1000) return `${Math.max(0, Math.round(ms))} 毫秒`
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return `${seconds} 秒`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} 分钟`
  const hours = Math.round(minutes / 60)
  if (hours < 48) return `${hours} 小时`
  return `${Math.round(hours / 24)} 天`
}

/** 详情页本地倒计时：pttl 在 fetchedAt 取得，返回 now 时刻的剩余毫秒（永久/已过期原样透传） */
export function computeLiveTtl(pttl, fetchedAt, now) {
  if (typeof pttl !== 'number' || !Number.isFinite(pttl) || pttl < 0) return pttl
  const elapsed = Math.max(0, Number(now) - Number(fetchedAt))
  return Math.max(0, pttl - elapsed)
}

export function formatBytes(bytes) {
  if (bytes === null || bytes === undefined) return '—'
  const num = Number(bytes)
  if (!Number.isFinite(num) || num < 0) return '—'
  if (num < 1024) return `${num} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = num / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`
}

export function formatUptime(seconds) {
  const total = Math.max(0, Math.trunc(Number(seconds) || 0))
  if (total < 60) return `${total} 秒`
  if (total < 3600) return `${Math.floor(total / 60)} 分钟`
  if (total < 86400) return `${Math.floor(total / 3600)} 小时`
  return `${Math.floor(total / 86400)} 天`
}

const NIL_LABEL = '(nil)'

export function formatRedisReply(reply, indent = 0): string {
  const pad = ' '.repeat(indent)
  if (reply === null || reply === undefined) return `${pad}${NIL_LABEL}`
  if (typeof reply === 'string')
    return `${pad}"${reply.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n')}"`
  if (typeof reply === 'number') return `${pad}(integer) ${reply}`
  if (typeof reply === 'boolean') return `${pad}(boolean) ${reply ? 'true' : 'false'}`
  if (Array.isArray(reply)) {
    if (reply.length === 0) return `${pad}(empty array)`
    return reply.map((item, index) => `${pad}${index + 1}) ${formatRedisReply(item, 0)}`).join('\n')
  }
  if (typeof reply === 'object') {
    try {
      return `${pad}${JSON.stringify(reply, null, 2).replace(/\n/g, `\n${pad}`)}`
    } catch {
      return `${pad}${String(reply)}`
    }
  }
  return `${pad}${String(reply)}`
}

/** 仅对以 { 或 [ 开头的合法 JSON 文本做美化，其余返回 null */
export function formatJsonText(text) {
  const raw = String(text ?? '').trim()
  if (!raw || (raw[0] !== '{' && raw[0] !== '[')) return null
  try {
    return JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    return null
  }
}

const TYPE_LABELS = Object.freeze({
  string: '字符串',
  hash: '哈希',
  list: '列表',
  set: '集合',
  zset: '有序集合',
  stream: '流',
  none: '不存在',
  unknown: '未知'
})

export function redisTypeLabel(type) {
  return TYPE_LABELS[String(type || '')] || String(type || 'unknown')
}

const TYPE_TONES = Object.freeze({
  string: 'success',
  hash: 'accent',
  list: 'warning',
  set: 'info',
  zset: 'accent',
  stream: 'info',
  unknown: 'muted'
})

export function redisTypeTone(type) {
  return TYPE_TONES[String(type || '')] || 'muted'
}
