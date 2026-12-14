// Redis 回复归一化与 INFO 解析：纯函数，便于单元测试

export function normalizeRedisReply(value: any): any {
  if (value === null || value === undefined) return null
  if (Buffer.isBuffer(value)) return value.toString('utf8')
  if (typeof value === 'bigint') return Number(value)
  if (Array.isArray(value)) return value.map((item) => normalizeRedisReply(item))
  if (typeof value === 'object') {
    const result: any = {}
    for (const [key, item] of Object.entries(value)) result[key] = normalizeRedisReply(item)
    return result
  }
  return value
}

export interface RedisInfoSection {
  name: string
  entries: { key: string; value: string }[]
}

export function parseRedisInfo(text: any): RedisInfoSection[] {
  const sections: RedisInfoSection[] = []
  let current: RedisInfoSection | null = null
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    if (line.startsWith('#')) {
      current = { name: line.replace(/^#+\s*/, '') || 'General', entries: [] }
      sections.push(current)
      continue
    }
    const index = line.indexOf(':')
    if (index <= 0) continue
    if (!current) {
      current = { name: 'General', entries: [] }
      sections.push(current)
    }
    current.entries.push({ key: line.slice(0, index), value: line.slice(index + 1) })
  }
  return sections
}
