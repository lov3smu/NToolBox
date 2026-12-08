export const MCP_TOOL_PREFIX = 'mcp__'

// 服务名不允许下划线，保证 mcp__<server>__<tool> 能用第一个双下划线切分
export const MCP_SERVER_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,31}$/

export const MCP_TRANSPORTS = ['stdio', 'http', 'sse']

const MAX_SERVERS = 16
const MAX_ARGS = 64
const MAX_ENV_ENTRIES = 32
const MAX_HEADERS = 16
const MAX_URL_LENGTH = 2048
const HEADER_NAME_PATTERN = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/

export function normalizeMcpTransport(value = undefined) {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : ''
  // streamable-http 是官方对 HTTP 传输的另一种写法
  if (text === 'http' || text === 'streamable-http' || text === 'streamable_http') return 'http'
  if (text === 'sse' || text === 'http-sse') return 'sse'
  return 'stdio'
}

export function isMcpToolName(name) {
  return typeof name === 'string' && name.startsWith(MCP_TOOL_PREFIX)
}

export function buildMcpToolName(server, tool) {
  const rawServer = String(server || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/^-+/, '')
    .slice(0, 32)
  const safeServer = rawServer.replace(/-+$/, '') || 'server'
  const rawTool =
    String(tool || '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/^_+/, '') || 'tool'
  const prefix = `${MCP_TOOL_PREFIX}${safeServer}__`
  return `${prefix}${rawTool.slice(0, Math.max(1, 64 - prefix.length))}`
}

export function parseMcpToolName(name) {
  if (!isMcpToolName(name)) return null
  const rest = name.slice(MCP_TOOL_PREFIX.length)
  const separator = rest.indexOf('__')
  if (separator <= 0 || separator === rest.length - 2) return null
  return { server: rest.slice(0, separator), tool: rest.slice(separator + 2) }
}

// 允许把「npx -y @scope/pkg」整行填进命令框：首个词为命令，其余为参数（支持引号包裹带空格的路径）
export function splitCommandLine(text) {
  const input = String(text || '').trim()
  if (!input) return { command: '', args: [] }

  const tokens: any[] = []
  let current = ''
  let quote = ''
  for (const char of input) {
    if (quote) {
      if (char === quote) quote = ''
      else current += char
    } else if (char === '"' || char === "'") {
      quote = char
    } else if (/\s/.test(char)) {
      if (current) {
        tokens.push(current)
        current = ''
      }
    } else {
      current += char
    }
  }
  if (current) tokens.push(current)
  return { command: tokens[0] || '', args: tokens.slice(1) }
}

function normalizeEnv(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const env: any = {}
  let count = 0
  for (const [key, value] of Object.entries(raw)) {
    if (count >= MAX_ENV_ENTRIES) break
    const name = typeof key === 'string' ? key.trim() : ''
    if (!name || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) continue
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') continue
    env[name] = String(value)
    count += 1
  }
  return env
}

function normalizeUrl(raw) {
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (!text || text.length > MAX_URL_LENGTH || /[\0\r\n]/.test(text)) return ''
  let parsed
  try {
    parsed = new URL(text)
  } catch {
    return ''
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return ''
  return parsed.toString()
}

function normalizeHeaders(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const headers: any = {}
  const seen = new Set()
  let count = 0
  for (const [key, value] of Object.entries(raw)) {
    if (count >= MAX_HEADERS) break
    const rawKey = typeof key === 'string' ? key : ''
    if (/[\0\r\n]/.test(rawKey)) continue
    const name = rawKey.trim()
    if (!name || !HEADER_NAME_PATTERN.test(name)) continue
    if (typeof value !== 'string' && typeof value !== 'number') continue
    const text = String(value).trim()
    if (!text || /[\0\r\n]/.test(text)) continue
    const lower = name.toLowerCase()
    if (seen.has(lower)) continue
    seen.add(lower)
    headers[name] = text
    count += 1
  }
  return headers
}

export function normalizeMcpServer(raw = undefined) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null

  const name = typeof raw.name === 'string' ? raw.name.trim().toLowerCase() : ''
  if (!MCP_SERVER_NAME_PATTERN.test(name)) return null

  const type = normalizeMcpTransport(raw.type ?? raw.transport)
  const enabled = raw.enabled !== false

  if (type !== 'stdio') {
    const url = normalizeUrl(raw.url)
    if (!url) return null
    const server: any = { name, type, url, enabled }
    const headers = normalizeHeaders(raw.headers)
    if (Object.keys(headers).length) server.headers = headers
    return server
  }

  const split = splitCommandLine(typeof raw.command === 'string' ? raw.command : '')
  const command = split.command
  if (!command || command.includes('\0')) return null

  const extraArgs = Array.isArray(raw.args)
    ? raw.args
        .filter((arg) => typeof arg === 'string' && !arg.includes('\0'))
        .map((arg) => arg.trim())
        .filter(Boolean)
    : []
  const args = [...split.args, ...extraArgs].slice(0, MAX_ARGS)

  const server: any = {
    name,
    type: 'stdio',
    command,
    args,
    env: normalizeEnv(raw.env),
    enabled
  }

  const cwd = typeof raw.cwd === 'string' ? raw.cwd.trim() : ''
  if (cwd && !cwd.includes('\0')) server.cwd = cwd

  return server
}

export function normalizeMcpServers(raw = undefined) {
  if (!Array.isArray(raw)) return []
  const result: any[] = []
  const seen = new Set()
  for (const item of raw) {
    const server = normalizeMcpServer(item)
    if (!server || seen.has(server.name)) continue
    seen.add(server.name)
    result.push(server)
    if (result.length >= MAX_SERVERS) break
  }
  return result
}
