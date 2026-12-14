export const PORT_SOURCES = Object.freeze(['ss', 'netstat', 'netstat-win', 'lsof'])

export const PORT_LIST_LIMIT = 1000

export const SSL_DEFAULT_PORT = 443

export function parsePortAddress(value) {
  if (typeof value !== 'string' || !value) return null
  const trimmed = value.trim()
  const separator = trimmed.lastIndexOf(':')
  if (separator === -1) return null
  const rawAddress = trimmed.slice(0, separator)
  const rawPort = trimmed.slice(separator + 1)
  if (!/^\d+$/.test(rawPort)) return null
  const port = Number(rawPort)
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null
  const address = rawAddress.replace(/^\[|\]$/g, '').replace(/%[a-z0-9]+$/i, '') || '*'
  return { address, port }
}

export function normalizePortEntry(raw = undefined) {
  if (!raw || typeof raw !== 'object') return null
  const protocol = raw.protocol === 'udp' ? 'udp' : raw.protocol === 'tcp' ? 'tcp' : ''
  if (!protocol) return null
  const port = Number(raw.port)
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null
  const address = typeof raw.address === 'string' && raw.address.trim() ? raw.address.trim().slice(0, 120) : '*'
  const pidValue = Number(raw.pid)
  const pid = Number.isInteger(pidValue) && pidValue > 0 ? pidValue : null
  const process = typeof raw.process === 'string' ? raw.process.trim().slice(0, 120) : ''
  return { protocol, address, port, pid, process }
}

export function normalizePortList(raw = undefined) {
  if (!Array.isArray(raw)) return []
  const seen = new Set()
  const items: any[] = []
  for (const entry of raw) {
    const normalized = normalizePortEntry(entry)
    if (!normalized) continue
    const key = `${normalized.protocol}|${normalized.address}|${normalized.port}|${normalized.pid ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    items.push(normalized)
    if (items.length >= PORT_LIST_LIMIT) break
  }
  return items.sort((left, right) => left.port - right.port || left.protocol.localeCompare(right.protocol))
}

function protocolOf(value) {
  const lower = String(value || '').toLowerCase()
  if (lower.startsWith('tcp')) return 'tcp'
  if (lower.startsWith('udp')) return 'udp'
  return ''
}

function parseSsLine(line) {
  const parts = line.trim().split(/\s+/)
  if (parts.length < 5) return null
  const protocol = protocolOf(parts[0])
  if (!protocol) return null
  const state = parts[1]
  if (protocol === 'tcp' && state !== 'LISTEN') return null
  const parsed = parsePortAddress(parts[4])
  if (!parsed) return null
  const processMatch = line.match(/users:\(\("([^"]+)",pid=(\d+)/)
  return {
    protocol,
    address: parsed.address,
    port: parsed.port,
    pid: processMatch ? Number(processMatch[2]) : null,
    process: processMatch ? processMatch[1] : ''
  }
}

function parseNetstatLine(line) {
  const parts = line.trim().split(/\s+/)
  if (parts.length < 4) return null
  const protocol = protocolOf(parts[0])
  if (!protocol) return null
  const parsed = parsePortAddress(parts[3])
  if (!parsed) return null
  const pidMatch = line.match(/(\d+)\/([^\s]+)\s*$/)
  if (protocol === 'tcp' && !/\bLISTEN\b/.test(line)) return null
  return {
    protocol,
    address: parsed.address,
    port: parsed.port,
    pid: pidMatch ? Number(pidMatch[1]) : null,
    process: pidMatch ? pidMatch[2] : ''
  }
}

export function parseNetstatWindows(text, processNames: any = {}) {
  if (typeof text !== 'string') return []
  const items: any[] = []
  for (const line of text.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/)
    if (parts.length < 4) continue
    const protocol = protocolOf(parts[0])
    if (!protocol) continue
    const parsed = parsePortAddress(parts[1])
    if (!parsed) continue
    const pidValue = Number(parts[parts.length - 1])
    const pid = Number.isInteger(pidValue) && pidValue > 0 ? pidValue : null
    if (protocol === 'tcp' && !/LISTENING/i.test(parts[3])) continue
    items.push({
      protocol,
      address: parsed.address,
      port: parsed.port,
      pid,
      process: (pid && processNames[pid]) || ''
    })
  }
  return normalizePortList(items)
}

export function parseTasklist(text) {
  const names: any = {}
  if (typeof text !== 'string') return names
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^"([^"]+)","(\d+)"/)
    if (match) names[Number(match[2])] = match[1]
  }
  return names
}

function parseLsofLine(line) {
  const parts = line.trim().split(/\s+/)
  if (parts.length < 9) return null
  const pid = Number(parts[1])
  if (!Number.isInteger(pid) || pid <= 0) return null
  const protocolIndex = parts.findIndex((part, index) => index >= 7 && (part === 'TCP' || part === 'UDP'))
  if (protocolIndex === -1) return null
  const protocol = parts[protocolIndex] === 'UDP' ? 'udp' : 'tcp'
  if (protocol === 'tcp' && !/\(LISTEN\)/.test(line)) return null
  const parsed = parsePortAddress(parts[protocolIndex + 1])
  if (!parsed) return null
  return {
    protocol,
    address: parsed.address,
    port: parsed.port,
    pid,
    process: parts[0]
  }
}

export function parseListeningPorts(text, source) {
  if (typeof text !== 'string') return []
  const items: any[] = []
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    let entry = null
    if (source === 'ss') entry = parseSsLine(line)
    else if (source === 'netstat') entry = parseNetstatLine(line)
    else if (source === 'lsof') entry = parseLsofLine(line)
    if (entry) items.push(entry)
  }
  return normalizePortList(items)
}

export function normalizeSslTarget(raw = undefined) {
  let host = ''
  let port = SSL_DEFAULT_PORT
  let servername = ''

  if (typeof raw === 'string') {
    host = raw.trim()
  } else if (raw && typeof raw === 'object') {
    host = typeof raw.host === 'string' ? raw.host.trim() : ''
    if (raw.port !== undefined && raw.port !== '') {
      const value = Number(raw.port)
      if (!Number.isInteger(value) || value <= 0 || value > 65535) return null
      port = value
    }
    servername = typeof raw.servername === 'string' ? raw.servername.trim() : ''
  }

  if (!host || host.length > 500) return null
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(host)) {
    let parsed
    try {
      parsed = new URL(host)
    } catch {
      return null
    }
    if (!/^https?:$/.test(parsed.protocol)) return null
    host = parsed.hostname
    if (parsed.port) port = Number(parsed.port)
  } else if ((host.match(/:/g) || []).length === 1 || host.startsWith('[')) {
    const parsed = parsePortAddress(host)
    if (!parsed) return null
    host = parsed.address
    port = parsed.port
  }

  host = host.replace(/^\[|\]$/g, '')
  if (!host || !/^[a-z0-9._:-]+$/i.test(host)) return null
  if (servername && (servername.length > 253 || !/^[a-z0-9._-]+$/i.test(servername))) return null
  return { host, port, servername }
}

export function normalizeCertificateInfo(raw = undefined) {
  if (!raw || typeof raw !== 'object') return { success: false, error: 'invalid-input' }
  if (!raw.success) {
    return {
      success: false,
      error: typeof raw.error === 'string' ? raw.error.slice(0, 300) : 'request-failed'
    }
  }
  const daysRemaining = Number(raw.daysRemaining)
  const chainLength = Number(raw.chainLength)
  return {
    success: true,
    host: typeof raw.host === 'string' ? raw.host.slice(0, 255) : '',
    port: Number.isInteger(Number(raw.port)) ? Number(raw.port) : SSL_DEFAULT_PORT,
    protocol: typeof raw.protocol === 'string' ? raw.protocol.slice(0, 40) : '',
    authorized: Boolean(raw.authorized),
    authorizationError: typeof raw.authorizationError === 'string' ? raw.authorizationError.slice(0, 300) : '',
    subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 500) : '',
    issuer: typeof raw.issuer === 'string' ? raw.issuer.slice(0, 500) : '',
    validFrom: typeof raw.validFrom === 'string' ? raw.validFrom.slice(0, 60) : '',
    validTo: typeof raw.validTo === 'string' ? raw.validTo.slice(0, 60) : '',
    daysRemaining: Number.isFinite(daysRemaining) ? Math.trunc(daysRemaining) : null,
    serialNumber: typeof raw.serialNumber === 'string' ? raw.serialNumber.slice(0, 120) : '',
    fingerprint256: typeof raw.fingerprint256 === 'string' ? raw.fingerprint256.slice(0, 200) : '',
    subjectAltName: typeof raw.subjectAltName === 'string' ? raw.subjectAltName.slice(0, 2000) : '',
    chainLength: Number.isFinite(chainLength) ? Math.max(1, Math.trunc(chainLength)) : 1
  }
}

export const DNS_RECORD_TYPES = Object.freeze(['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'PTR', 'SRV'])
export const DNS_RECORD_LIMIT = 50
export const PORT_PROBE_DEFAULT_TIMEOUT = 3000
export const HEADER_CHECK_DEFAULT_TIMEOUT = 8000
export const HEADER_CHECK_METHODS = Object.freeze(['HEAD', 'GET'])
export const HEADER_CHECK_MAX_REDIRECTS = 5
export const HEADER_CHECK_HEADER_LIMIT = 100
export const HEADER_CHECK_SECURITY_HEADERS = Object.freeze([
  'strict-transport-security',
  'content-security-policy',
  'x-content-type-options',
  'x-frame-options',
  'referrer-policy'
])

const DNS_HOST_PATTERN = /^[a-z0-9._:-]+$/i
const SENSITIVE_RESPONSE_HEADERS = new Set(['set-cookie', 'set-cookie2', 'proxy-authorization'])

function normalizeDnsHost(value) {
  if (typeof value !== 'string') return ''
  const host = value
    .trim()
    .replace(/^\[|\]$/g, '')
    .toLowerCase()
  if (!host || host.length > 253 || !DNS_HOST_PATTERN.test(host)) return ''
  return host
}

function normalizeTimeout(value, fallback, min, max) {
  if (value === undefined || value === null || value === '') return fallback
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(parsed)))
}

export function normalizeDnsTarget(raw = undefined) {
  let host = ''
  let type = 'A'
  if (typeof raw === 'string') {
    host = raw
  } else if (raw && typeof raw === 'object') {
    host = typeof raw.host === 'string' ? raw.host : ''
    if (raw.type !== undefined && raw.type !== null && raw.type !== '') {
      const candidate = String(raw.type).trim().toUpperCase()
      if (!DNS_RECORD_TYPES.includes(candidate)) return null
      type = candidate
    }
  }
  const normalizedHost = normalizeDnsHost(host)
  if (!normalizedHost) return null
  return { host: normalizedHost, type }
}

export function normalizeDnsResult(raw = undefined) {
  if (!raw || typeof raw !== 'object') return { success: false, error: 'invalid-result', duration: 0 }
  const host = normalizeDnsHost(raw.host)
  const type = DNS_RECORD_TYPES.includes(String(raw.type || '').toUpperCase()) ? String(raw.type).toUpperCase() : 'A'
  const duration = Number.isFinite(Number(raw.duration)) ? Math.max(0, Math.trunc(Number(raw.duration))) : 0
  if (!raw.success) {
    return {
      success: false,
      host,
      type,
      duration,
      error: typeof raw.error === 'string' && raw.error.trim() ? raw.error.trim().slice(0, 120) : 'lookup-failed'
    }
  }
  const rawRecords = Array.isArray(raw.records) ? raw.records : []
  const seen = new Set<string>()
  const records: any[] = []
  let truncated = Boolean(raw.truncated)
  for (const entry of rawRecords) {
    const value = String(typeof entry === 'string' ? entry : (entry?.value ?? entry?.address ?? '')).trim()
    if (!value) continue
    const ttlValue = Number(entry?.ttl)
    const ttl = Number.isFinite(ttlValue) && ttlValue >= 0 ? Math.trunc(ttlValue) : null
    const priorityValue = Number(entry?.priority)
    const priority = Number.isFinite(priorityValue) && priorityValue >= 0 ? Math.trunc(priorityValue) : null
    const key = `${value}|${ttl ?? ''}|${priority ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    if (records.length >= DNS_RECORD_LIMIT) {
      truncated = true
      break
    }
    records.push({ value: value.slice(0, 2048), ttl, priority })
  }
  return { success: true, host, type, duration, records, truncated }
}

export function normalizePortProbeTarget(raw = undefined) {
  let host: string
  let port: number | null
  let timeoutMs = PORT_PROBE_DEFAULT_TIMEOUT
  if (typeof raw === 'string') {
    const parsed = parsePortAddress(raw)
    if (!parsed) return null
    host = parsed.address === '*' ? '' : parsed.address
    port = parsed.port
  } else if (raw && typeof raw === 'object') {
    host = typeof raw.host === 'string' ? raw.host : ''
    const value = Number(raw.port)
    if (!Number.isInteger(value) || value <= 0 || value > 65535) return null
    port = value
    timeoutMs = normalizeTimeout(raw.timeoutMs, PORT_PROBE_DEFAULT_TIMEOUT, 500, 15000)
  } else {
    return null
  }
  const normalizedHost = normalizeDnsHost(host)
  if (!normalizedHost || !Number.isInteger(port) || !port || port < 1 || port > 65535) return null
  return { host: normalizedHost, port, timeoutMs }
}

export function normalizePortProbeResult(raw = undefined) {
  if (!raw || typeof raw !== 'object') return { success: false, error: 'invalid-result' }
  if (!raw.success) {
    return {
      success: false,
      error: typeof raw.error === 'string' && raw.error.trim() ? raw.error.trim().slice(0, 120) : 'probe-failed',
      host: normalizeDnsHost(raw.host),
      port: Number.isInteger(Number(raw.port)) ? Number(raw.port) : null
    }
  }
  const port = Number(raw.port)
  const latencyValue = Number(raw.latencyMs)
  return {
    success: true,
    host: normalizeDnsHost(raw.host),
    port: Number.isInteger(port) && port > 0 && port <= 65535 ? port : null,
    reachable: Boolean(raw.reachable),
    address: typeof raw.address === 'string' ? raw.address.trim().slice(0, 120) : '',
    latencyMs: Number.isFinite(latencyValue) && latencyValue >= 0 ? Math.trunc(latencyValue) : null,
    error: typeof raw.error === 'string' ? raw.error.trim().slice(0, 120) : ''
  }
}

export function normalizeHeaderCheckTarget(raw = undefined) {
  let urlText: string
  let method = 'HEAD'
  let timeoutMs = HEADER_CHECK_DEFAULT_TIMEOUT
  if (typeof raw === 'string') {
    urlText = raw.trim()
  } else if (raw && typeof raw === 'object') {
    urlText = typeof raw.url === 'string' ? raw.url.trim() : ''
    if (raw.method !== undefined && raw.method !== null && raw.method !== '') {
      const candidate = String(raw.method).trim().toUpperCase()
      if (!HEADER_CHECK_METHODS.includes(candidate)) return null
      method = candidate
    }
    timeoutMs = normalizeTimeout(raw.timeoutMs, HEADER_CHECK_DEFAULT_TIMEOUT, 1000, 15000)
  } else {
    return null
  }
  if (!urlText || urlText.length > 2048) return null
  let parsed
  try {
    parsed = new URL(urlText)
  } catch {
    return null
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  if (parsed.username || parsed.password) return null
  if (!parsed.hostname) return null
  return { url: parsed.toString(), method, timeoutMs }
}

export function normalizeHeaderCheckResult(raw = undefined) {
  if (!raw || typeof raw !== 'object') return { success: false, error: 'invalid-result', url: '', duration: 0 }
  const duration = Number.isFinite(Number(raw.duration)) ? Math.max(0, Math.trunc(Number(raw.duration))) : 0
  const url = typeof raw.url === 'string' ? raw.url.slice(0, 2048) : ''
  if (!raw.success) {
    return {
      success: false,
      url,
      duration,
      error: typeof raw.error === 'string' && raw.error.trim() ? raw.error.trim().slice(0, 120) : 'request-failed'
    }
  }
  const rawHeaders = Array.isArray(raw.headers) ? raw.headers : []
  const headers: any[] = []
  const seen = new Set<string>()
  let headersTruncated = Boolean(raw.headersTruncated)
  for (const entry of rawHeaders) {
    const name = String(entry?.name ?? entry?.key ?? '')
      .trim()
      .toLowerCase()
      .slice(0, 120)
    if (!name) continue
    let value = String(entry?.value ?? '').trim()
    if (SENSITIVE_RESPONSE_HEADERS.has(name)) value = '[redacted]'
    value = value.slice(0, 1024)
    const key = `${name}\n${value}`
    if (seen.has(key)) continue
    seen.add(key)
    if (headers.length >= HEADER_CHECK_HEADER_LIMIT) {
      headersTruncated = true
      break
    }
    headers.push({ name, value })
  }
  headers.sort((left, right) => left.name.localeCompare(right.name) || left.value.localeCompare(right.value))
  const status = Number(raw.status)
  const redirectsValue = Number(raw.redirects)
  const redirects = Number.isFinite(redirectsValue) && redirectsValue > 0 ? Math.trunc(redirectsValue) : 0
  return {
    success: true,
    url,
    status: Number.isInteger(status) && status >= 0 && status <= 999 ? status : 0,
    statusText: typeof raw.statusText === 'string' ? raw.statusText.trim().slice(0, 200) : '',
    redirected: Boolean(raw.redirected) || redirects > 0,
    redirects,
    duration,
    headers,
    headersTruncated
  }
}
