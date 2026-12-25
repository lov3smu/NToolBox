// Redis 连接配置与命令工具：渲染进程 / 主进程共用，禁止引入 Electron 或 Node 专属能力

export const REDIS_DEFAULT_HOST = 'localhost'
export const REDIS_DEFAULT_PORT = 6379
export const REDIS_DB_MIN = 0
export const REDIS_DB_MAX = 255
export const REDIS_CONNECT_TIMEOUTS = Object.freeze([3, 5, 10, 20, 30])
export const DEFAULT_REDIS_CONNECT_TIMEOUT = 10
export const REDIS_SCAN_COUNTS = Object.freeze([100, 200, 500, 1000])
export const DEFAULT_REDIS_SCAN_COUNT = 200
export const REDIS_MAX_SCAN_COUNT = 1000
export const REDIS_VALUE_PAGE_SIZE = 200
export const REDIS_KEY_TYPES = Object.freeze(['string', 'hash', 'list', 'set', 'zset', 'stream'])
export const REDIS_MAX_CONNECTIONS = 200

function clampInt(value, min, max, fallback) {
  const num = Math.trunc(Number(value))
  if (!Number.isFinite(num)) return fallback
  return Math.min(Math.max(num, min), max)
}

export function normalizeRedisPort(value) {
  const num = Math.trunc(Number(value))
  if (!Number.isFinite(num) || num <= 0) return REDIS_DEFAULT_PORT
  return Math.min(num, 65535)
}

export function normalizeRedisDb(value) {
  return clampInt(value, REDIS_DB_MIN, REDIS_DB_MAX, 0)
}

export function normalizeRedisConnectTimeout(value) {
  const num = Math.trunc(Number(value))
  return REDIS_CONNECT_TIMEOUTS.includes(num) ? num : DEFAULT_REDIS_CONNECT_TIMEOUT
}

export function normalizeRedisScanCount(value) {
  const num = Math.trunc(Number(value))
  if (REDIS_SCAN_COUNTS.includes(num)) return num
  return clampInt(value, 10, REDIS_MAX_SCAN_COUNT, DEFAULT_REDIS_SCAN_COUNT)
}

export function normalizeRedisKeyPattern(value) {
  return String(value ?? '').slice(0, 512)
}

export function normalizeRedisConnection(raw: any = {}) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const ssh = source.ssh && typeof source.ssh === 'object' ? source.ssh : {}
  const tls = source.tls && typeof source.tls === 'object' ? source.tls : {}
  return {
    name: String(source.name || '').trim(),
    group: String(source.group || '').trim(),
    color: typeof source.color === 'string' ? source.color : '',
    host: String(source.host || REDIS_DEFAULT_HOST).trim() || REDIS_DEFAULT_HOST,
    port: normalizeRedisPort(source.port),
    username: String(source.username || '').trim(),
    password: typeof source.password === 'string' ? source.password : '',
    savePassword: source.savePassword !== false,
    db: normalizeRedisDb(source.db),
    tls: {
      enabled: tls.enabled === true,
      verify: tls.verify !== false
    },
    ssh: {
      enabled: ssh.enabled === true,
      host: String(ssh.host || '').trim(),
      port: clampInt(ssh.port, 1, 65535, 22),
      user: String(ssh.user || '').trim(),
      keyPath: String(ssh.keyPath || '').trim()
    },
    connectTimeout: normalizeRedisConnectTimeout(source.connectTimeout),
    readOnly: source.readOnly === true,
    autoConnect: source.autoConnect === true
  }
}

export function normalizeRedisConnections(list) {
  const source = Array.isArray(list) ? list : []
  const result: any[] = []
  const seen = new Set<string>()
  for (const item of source) {
    if (result.length >= REDIS_MAX_CONNECTIONS) break
    const connection = normalizeRedisConnection(item)
    if (!connection.name || seen.has(connection.name)) continue
    seen.add(connection.name)
    result.push(connection)
  }
  return result
}

// SCAN 参数构造：pattern 为空或 * 时不加 MATCH，type 非法时忽略
export function buildRedisScanArgs({ cursor = '0', pattern = '', type = '', count }: any = {}) {
  const args = ['SCAN', String(cursor || '0')]
  const match = String(pattern || '').trim()
  if (match && match !== '*') args.push('MATCH', match)
  const keyType = String(type || '')
    .trim()
    .toLowerCase()
  if (REDIS_KEY_TYPES.includes(keyType)) args.push('TYPE', keyType)
  args.push('COUNT', String(normalizeRedisScanCount(count)))
  return args
}

const REDIS_ESCAPE_MAP = { n: '\n', r: '\r', t: '\t', b: '\b', a: '\x07' }

// 命令行拆词：支持单/双引号与反斜杠转义（与 redis-cli 一致：双引号内翻译 \n \xHH，单引号仅 \' 生效）
export function splitRedisCommandLine(line) {
  const input = String(line ?? '')
  const args: string[] = []
  let current = ''
  let quote = ''
  let hasToken = false
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]
    if (quote === '"' && char === '\\' && index + 1 < input.length) {
      const next = input[index + 1]
      const hex = input.slice(index + 2, index + 4)
      if (next === 'x' && /^[0-9a-fA-F]{2}$/.test(hex)) {
        current += String.fromCharCode(parseInt(hex, 16))
        index += 3
      } else {
        current += REDIS_ESCAPE_MAP[next] ?? next
        index += 1
      }
      hasToken = true
      continue
    }
    if (quote === "'" && char === '\\' && input[index + 1] === "'") {
      current += "'"
      index += 1
      hasToken = true
      continue
    }
    if (quote) {
      if (char === quote) {
        quote = ''
        hasToken = true
        continue
      }
      current += char
      hasToken = true
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      hasToken = true
      continue
    }
    if (char === '\\' && index + 1 < input.length) {
      index += 1
      current += input[index]
      hasToken = true
      continue
    }
    if (/\s/.test(char)) {
      if (hasToken) {
        args.push(current)
        current = ''
        hasToken = false
      }
      continue
    }
    current += char
    hasToken = true
  }
  if (hasToken) args.push(current)
  return args
}

const REDIS_READ_COMMANDS = new Set([
  'PING',
  'ECHO',
  'TYPE',
  'EXISTS',
  'TTL',
  'PTTL',
  'PEXPIRETIME',
  'EXPIRETIME',
  'KEYS',
  'SCAN',
  'RANDOMKEY',
  'DBSIZE',
  'INFO',
  'TIME',
  'LASTSAVE',
  'ROLE',
  'GET',
  'MGET',
  'STRLEN',
  'GETRANGE',
  'SUBSTR',
  'GETBIT',
  'BITCOUNT',
  'BITPOS',
  'BITFIELD_RO',
  'LCS',
  'HGET',
  'HMGET',
  'HGETALL',
  'HLEN',
  'HEXISTS',
  'HKEYS',
  'HVALS',
  'HSTRLEN',
  'HRANDFIELD',
  'HSCAN',
  'LINDEX',
  'LLEN',
  'LRANGE',
  'LPOS',
  'SMEMBERS',
  'SISMEMBER',
  'SMISMEMBER',
  'SCARD',
  'SRANDMEMBER',
  'SINTER',
  'SUNION',
  'SDIFF',
  'SINTERCARD',
  'SSCAN',
  'ZRANGE',
  'ZREVRANGE',
  'ZRANGEBYSCORE',
  'ZREVRANGEBYSCORE',
  'ZRANGEBYLEX',
  'ZREVRANGEBYLEX',
  'ZSCORE',
  'ZMSCORE',
  'ZCARD',
  'ZCOUNT',
  'ZLEXCOUNT',
  'ZRANK',
  'ZREVRANK',
  'ZRANDMEMBER',
  'ZDIFF',
  'ZINTER',
  'ZUNION',
  'ZINTERCARD',
  'ZSCAN',
  'XRANGE',
  'XREVRANGE',
  'XLEN',
  'XINFO',
  'XPENDING',
  'GEOPOS',
  'GEODIST',
  'GEOHASH',
  'GEOSEARCH',
  'PFCOUNT',
  'EVAL_RO',
  'EVALSHA_RO',
  'WAIT'
])

const CONFIG_READ_SUBCOMMANDS = new Set(['GET'])
const CLIENT_READ_SUBCOMMANDS = new Set(['LIST', 'INFO', 'GETNAME', 'ID'])
const MEMORY_READ_SUBCOMMANDS = new Set(['USAGE', 'STATS', 'DOCTOR'])
const OBJECT_READ_SUBCOMMANDS = new Set(['ENCODING', 'REFCOUNT', 'IDLETIME', 'FREQ'])
const SLOWLOG_READ_SUBCOMMANDS = new Set(['GET', 'LEN'])
const FUNCTION_READ_SUBCOMMANDS = new Set(['LIST', 'STATS', 'DUMP'])
const SCRIPT_READ_SUBCOMMANDS = new Set(['EXISTS'])

// 只读连接的命令闸门：白名单制，容器类命令按子命令细分；未知命令一律拒绝
export function isRedisReadCommand(args) {
  if (!Array.isArray(args) || args.length === 0) return false
  const command = String(args[0] || '').toUpperCase()
  const subcommand = String(args[1] || '').toUpperCase()
  if (command === 'CONFIG') return CONFIG_READ_SUBCOMMANDS.has(subcommand)
  if (command === 'CLIENT') return CLIENT_READ_SUBCOMMANDS.has(subcommand)
  if (command === 'MEMORY') return MEMORY_READ_SUBCOMMANDS.has(subcommand)
  if (command === 'OBJECT') return OBJECT_READ_SUBCOMMANDS.has(subcommand)
  if (command === 'SLOWLOG') return SLOWLOG_READ_SUBCOMMANDS.has(subcommand)
  if (command === 'FUNCTION') return FUNCTION_READ_SUBCOMMANDS.has(subcommand)
  if (command === 'SCRIPT') return SCRIPT_READ_SUBCOMMANDS.has(subcommand)
  if (command === 'PUBSUB') return true
  if (command === 'COMMAND') return true
  return REDIS_READ_COMMANDS.has(command)
}
