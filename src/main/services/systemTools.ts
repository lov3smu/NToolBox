import { execFile } from 'node:child_process'
import dns from 'node:dns/promises'
import net, { isIP } from 'node:net'
import tls from 'node:tls'
import {
  HEADER_CHECK_DEFAULT_TIMEOUT,
  HEADER_CHECK_MAX_REDIRECTS,
  normalizeCertificateInfo,
  normalizeDnsResult,
  normalizeDnsTarget,
  normalizeHeaderCheckResult,
  normalizeHeaderCheckTarget,
  normalizePortList,
  normalizePortProbeResult,
  normalizePortProbeTarget,
  normalizeSslTarget,
  parseListeningPorts,
  parseNetstatWindows,
  parseTasklist
} from '../../shared/systemTools'
import { netFetch, netFetchPinned } from './network/network'
import { resolvePublicHost } from './network/publicHost'

const COMMAND_TIMEOUT_MS = 6000
const SSL_TIMEOUT_MS = 10000
const MAX_OUTPUT = 8 * 1024 * 1024

function runCommand(file, args, timeout = COMMAND_TIMEOUT_MS) {
  return new Promise((resolve) => {
    execFile(file, args, { timeout, maxBuffer: MAX_OUTPUT, windowsHide: true }, (error, stdout) => {
      if (error?.code === 'ENOENT') {
        resolve(null)
        return
      }
      resolve(typeof stdout === 'string' ? stdout : '')
    })
  })
}

async function collectPosixPorts() {
  const attempts = [
    { command: 'ss', args: ['-tulpn'], source: 'ss' },
    { command: 'netstat', args: ['-tulpn'], source: 'netstat' }
  ]
  for (const attempt of attempts) {
    const output = await runCommand(attempt.command, attempt.args)
    if (output === null) continue
    const items = parseListeningPorts(output, attempt.source)
    if (items.length) return { items, source: attempt.source }
  }
  return { items: [], source: '' }
}

async function collectLsofPorts() {
  const tcp = await runCommand('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN'])
  const udp = await runCommand('lsof', ['-nP', '-iUDP'])
  const items = normalizePortList([
    ...parseListeningPorts(tcp || '', 'lsof'),
    ...parseListeningPorts(udp || '', 'lsof')
  ])
  return { items, source: items.length ? 'lsof' : '' }
}

async function collectWindowsPorts() {
  const output = await runCommand('netstat', ['-ano'])
  if (output === null) return { items: [], source: '' }
  const tasklist = (await runCommand('tasklist', ['/fo', 'csv', '/nh'])) || ''
  const items = parseNetstatWindows(output, parseTasklist(tasklist))
  return { items, source: items.length ? 'netstat' : '' }
}

export async function listListeningPorts() {
  try {
    const result =
      process.platform === 'win32'
        ? await collectWindowsPorts()
        : process.platform === 'darwin'
          ? await collectLsofPorts()
          : await collectPosixPorts()
    if (!result.source && !result.items.length) {
      return { success: false, error: 'command-unavailable', items: [] }
    }
    return { success: true, items: result.items, source: result.source, platform: process.platform }
  } catch {
    return { success: false, error: 'command-failed', items: [] }
  }
}

function certificateName(name) {
  if (!name || typeof name !== 'object') return ''
  const parts = [name.CN, name.O, name.C].filter((value) => typeof value === 'string' && value.trim())
  return parts.join(' · ')
}

function chainLengthOf(certificate) {
  let length = 1
  const seen = new Set<any>()
  let current = certificate?.issuerCertificate
  while (current && typeof current === 'object' && length < 10) {
    const key = current.fingerprint256 || current.serialNumber
    if (!key || seen.has(key)) break
    seen.add(key)
    length += 1
    current = current.issuerCertificate
  }
  return length
}

function sslErrorCode(error) {
  const code = String(error?.code || '')
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'dns-not-found'
  if (code === 'ECONNREFUSED') return 'connection-refused'
  if (code === 'ETIMEDOUT' || code === 'ESOCKETTIMEDOUT') return 'timeout'
  if (code === 'ECONNRESET') return 'connection-reset'
  if (
    code.startsWith('CERT_') ||
    code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
    code === 'DEPTH_ZERO_SELF_SIGNED_CERT'
  ) {
    return 'certificate-invalid'
  }
  return 'request-failed'
}

export function checkCertificate(input) {
  const target = normalizeSslTarget(input)
  if (!target) return Promise.resolve({ success: false, error: 'invalid-target' })

  return new Promise((resolve) => {
    let settled = false
    const socket = tls.connect(
      {
        host: target.host,
        port: target.port,
        servername: target.servername || (isIP(target.host) ? undefined : target.host),
        rejectUnauthorized: false,
        timeout: SSL_TIMEOUT_MS
      },
      () => {
        try {
          const certificate = socket.getPeerCertificate(true)
          if (!certificate || !certificate.valid_to) {
            finish({ success: false, error: 'no-certificate' })
            return
          }
          const validTo = new Date(certificate.valid_to).getTime()
          finish(
            normalizeCertificateInfo({
              success: true,
              host: target.host,
              port: target.port,
              protocol: socket.getProtocol() || '',
              authorized: socket.authorized,
              authorizationError: socket.authorizationError ? String(socket.authorizationError) : '',
              subject: certificateName(certificate.subject),
              issuer: certificateName(certificate.issuer),
              validFrom: Number.isFinite(new Date(certificate.valid_from).getTime())
                ? new Date(certificate.valid_from).toISOString()
                : '',
              validTo: Number.isFinite(validTo) ? new Date(validTo).toISOString() : '',
              daysRemaining: Number.isFinite(validTo) ? Math.floor((validTo - Date.now()) / 86400000) : null,
              serialNumber: certificate.serialNumber || '',
              fingerprint256: certificate.fingerprint256 || '',
              subjectAltName: certificate.subjectaltname || '',
              chainLength: chainLengthOf(certificate)
            })
          )
        } catch {
          finish({ success: false, error: 'read-failed' })
        }
      }
    )

    function finish(result) {
      if (settled) return
      settled = true
      socket.destroy()
      resolve(result)
    }

    socket.on('timeout', () => finish({ success: false, error: 'timeout' }))
    socket.on('error', (error) => finish({ success: false, error: sslErrorCode(error) }))
  })
}

const NETWORK_LOOKUP_TIMEOUT_MS = 5000
const NETWORK_HEADERS_USER_AGENT = 'NToolBox Network Diagnostics'

function publicHostErrorCode(error) {
  const message = String(error?.message || '')
  if (message.includes('无法解析')) return 'dns-not-found'
  if (message.includes('不允许访问') || message.includes('本地或内网') || message.includes('拒绝访问')) {
    return 'blocked-target'
  }
  return 'request-failed'
}

function dnsErrorCode(error) {
  const code = String(error?.code || '')
  if (code === 'ENOTFOUND' || code === 'NXDOMAIN') return 'dns-not-found'
  if (code === 'ENODATA') return 'no-records'
  if (code === 'ETIMEOUT' || code === 'ETIMEDOUT') return 'timeout'
  if (code === 'ESERVFAIL') return 'dns-failed'
  if (code === 'ECONNREFUSED' || code === 'EREFUSED') return 'dns-refused'
  if (code === 'EINVAL') return 'invalid-target'
  return 'lookup-failed'
}

export async function lookupDns(input, options: any = {}) {
  const target = normalizeDnsTarget(input)
  if (!target) return normalizeDnsResult({ success: false, error: 'invalid-target', duration: 0 })
  const started = Date.now()
  if (options?.publicOnly) {
    try {
      await resolvePublicHost(target.host)
    } catch (error) {
      return normalizeDnsResult({
        success: false,
        host: target.host,
        type: target.type,
        duration: Date.now() - started,
        error: publicHostErrorCode(error)
      })
    }
  }

  const resolver = new dns.Resolver({ timeout: NETWORK_LOOKUP_TIMEOUT_MS, tries: 1 })
  try {
    let records: any[] = []
    if (target.type === 'A') {
      const list = await resolver.resolve4(target.host, { ttl: true })
      records = list.map((item: any) => ({ value: item.address, ttl: item.ttl }))
    } else if (target.type === 'AAAA') {
      const list = await resolver.resolve6(target.host, { ttl: true })
      records = list.map((item: any) => ({ value: item.address, ttl: item.ttl }))
    } else if (target.type === 'CNAME') {
      const list = await resolver.resolveCname(target.host)
      records = list.map((value) => ({ value }))
    } else if (target.type === 'MX') {
      const list = await resolver.resolveMx(target.host)
      records = list.map((item) => ({ value: item.exchange, priority: item.priority }))
    } else if (target.type === 'NS') {
      const list = await resolver.resolveNs(target.host)
      records = list.map((value) => ({ value }))
    } else if (target.type === 'TXT') {
      const list = await resolver.resolveTxt(target.host)
      records = list.map((chunks) => ({ value: chunks.join('') }))
    } else if (target.type === 'PTR') {
      const list = await resolver.resolvePtr(target.host)
      records = list.map((value) => ({ value }))
    } else if (target.type === 'SRV') {
      const list = await resolver.resolveSrv(target.host)
      records = list.map((item) => ({
        value: `${item.priority} ${item.weight} ${item.port} ${item.name}`,
        priority: item.priority
      }))
    }
    return normalizeDnsResult({
      success: true,
      host: target.host,
      type: target.type,
      duration: Date.now() - started,
      records
    })
  } catch (error) {
    return normalizeDnsResult({
      success: false,
      host: target.host,
      type: target.type,
      duration: Date.now() - started,
      error: dnsErrorCode(error)
    })
  } finally {
    try {
      resolver.cancel()
    } catch {
      // 查询已结束，取消失败可忽略
    }
  }
}

function portErrorCode(error) {
  const code = String(error?.code || '')
  if (code === 'ECONNREFUSED') return 'connection-refused'
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'dns-not-found'
  if (code === 'ETIMEDOUT') return 'timeout'
  if (code === 'EHOSTUNREACH') return 'host-unreachable'
  if (code === 'ENETUNREACH') return 'network-unreachable'
  if (code === 'ECONNRESET') return 'connection-reset'
  return 'connect-failed'
}

export async function probePort(input, options: any = {}) {
  const target = normalizePortProbeTarget(input)
  if (!target) return normalizePortProbeResult({ success: false, error: 'invalid-target' })
  let connectHost = target.host
  if (options?.publicOnly) {
    try {
      const addresses = await resolvePublicHost(target.host)
      connectHost = addresses[0].address
    } catch (error) {
      return normalizePortProbeResult({ success: false, error: publicHostErrorCode(error) })
    }
  }

  return await new Promise<any>((resolve) => {
    const started = Date.now()
    let settled = false
    const socket = net.createConnection({ host: connectHost, port: target.port })
    const finish = (result) => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve(
        normalizePortProbeResult({
          host: target.host,
          port: target.port,
          ...result
        })
      )
    }
    socket.setTimeout(target.timeoutMs)
    socket.once('connect', () =>
      finish({
        success: true,
        reachable: true,
        address: socket.remoteAddress || connectHost,
        latencyMs: Date.now() - started
      })
    )
    socket.once('timeout', () =>
      finish({
        success: true,
        reachable: false,
        error: 'timeout',
        latencyMs: Date.now() - started
      })
    )
    socket.once('error', (error) =>
      finish({
        success: true,
        reachable: false,
        error: portErrorCode(error),
        latencyMs: Date.now() - started
      })
    )
  })
}

async function cancelResponseBody(response) {
  try {
    await response?.body?.cancel?.()
  } catch {
    // 仅探测响应头，取消失败不影响结果
  }
}

function headerErrorCode(error, publicOnly) {
  const message = String(error?.message || '')
  const code = String(error?.code || error?.cause?.code || '')
  if (error?.name === 'AbortError' || code === 'ABORT_ERR' || /ERR_ABORTED|aborted/i.test(message)) {
    return 'timeout'
  }
  if (publicOnly) {
    if (message.includes('无法解析')) return 'dns-not-found'
    if (message.includes('不允许访问') || message.includes('本地或内网') || message.includes('拒绝访问')) {
      return 'blocked-target'
    }
    if (message.includes('代理')) return 'proxy-unsupported'
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'dns-not-found'
  if (code === 'ECONNREFUSED') return 'connection-refused'
  if (code === 'ETIMEDOUT' || code === 'ESOCKETTIMEDOUT') return 'timeout'
  if (code === 'ECONNRESET') return 'connection-reset'
  if (code.startsWith('CERT_') || code === 'DEPTH_ZERO_SELF_SIGNED_CERT') return 'certificate-invalid'
  return 'request-failed'
}

export async function checkHeaders(input, options: any = {}) {
  const target = normalizeHeaderCheckTarget(input)
  if (!target) return normalizeHeaderCheckResult({ success: false, error: 'invalid-target', duration: 0 })
  const started = Date.now()
  const controller = new AbortController()
  const timeoutMs = target.timeoutMs || HEADER_CHECK_DEFAULT_TIMEOUT
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  let current = new URL(target.url)
  let redirects = 0
  try {
    for (;;) {
      const requestOptions: any = {
        method: target.method,
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'user-agent': NETWORK_HEADERS_USER_AGENT,
          accept: '*/*',
          'accept-encoding': 'identity'
        }
      }
      let response
      if (options?.publicOnly) {
        const addresses = await resolvePublicHost(current.hostname)
        response = await netFetchPinned(current.toString(), { ...requestOptions, addresses })
      } else {
        response = await netFetch(current.toString(), requestOptions)
      }
      const location = response.headers.get('location')
      if (response.status >= 300 && response.status < 400 && location) {
        if (redirects >= HEADER_CHECK_MAX_REDIRECTS) {
          await cancelResponseBody(response)
          return normalizeHeaderCheckResult({
            success: false,
            url: current.toString(),
            duration: Date.now() - started,
            error: 'too-many-redirects'
          })
        }
        let next
        try {
          next = new URL(location, current)
        } catch {
          await cancelResponseBody(response)
          return normalizeHeaderCheckResult({
            success: false,
            url: current.toString(),
            duration: Date.now() - started,
            error: 'invalid-redirect'
          })
        }
        const validated = normalizeHeaderCheckTarget({
          url: next.toString(),
          method: target.method,
          timeoutMs
        })
        await cancelResponseBody(response)
        if (!validated) {
          return normalizeHeaderCheckResult({
            success: false,
            url: current.toString(),
            duration: Date.now() - started,
            error: 'invalid-redirect'
          })
        }
        redirects += 1
        current = new URL(validated.url)
        continue
      }
      const headers: any[] = []
      response.headers.forEach((value, name) => headers.push({ name, value }))
      await cancelResponseBody(response)
      return normalizeHeaderCheckResult({
        success: true,
        url: current.toString(),
        status: response.status,
        statusText: response.statusText || '',
        redirected: redirects > 0,
        redirects,
        duration: Date.now() - started,
        headers
      })
    }
  } catch (error) {
    return normalizeHeaderCheckResult({
      success: false,
      url: current.toString(),
      duration: Date.now() - started,
      error: headerErrorCode(error, options?.publicOnly)
    })
  } finally {
    clearTimeout(timer)
  }
}
