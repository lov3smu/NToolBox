import { DNS_RECORD_LIMIT, HEADER_CHECK_SECURITY_HEADERS } from '../../../../shared/systemTools'
import { checkHeaders, lookupDns, probePort } from '../../../services/systemTools'

const DNS_ERROR_LABELS = {
  'invalid-target': '目标域名或记录类型无效',
  'dns-not-found': '域名解析失败',
  'no-records': '没有查询到对应类型的记录',
  timeout: 'DNS 查询超时',
  'dns-failed': 'DNS 服务器返回失败',
  'dns-refused': 'DNS 服务器拒绝请求',
  'blocked-target': '目标地址位于本地或内网，仅允许查询公网地址',
  'lookup-failed': 'DNS 查询失败'
}

const PORT_ERROR_LABELS = {
  'invalid-target': '主机地址或端口无效',
  timeout: '连接超时',
  'connection-refused': '连接被拒绝',
  'dns-not-found': '域名解析失败',
  'host-unreachable': '主机不可达',
  'network-unreachable': '网络不可达',
  'connection-reset': '连接被重置',
  'connect-failed': '连接失败',
  'blocked-target': '目标地址位于本地或内网，仅允许探测公网地址',
  'request-failed': '目标解析失败'
}

const HEADER_ERROR_LABELS = {
  'invalid-target': 'URL 格式无效',
  timeout: '请求超时',
  'dns-not-found': '域名解析失败',
  'blocked-target': '目标地址位于本地或内网，仅允许访问公网地址',
  'proxy-unsupported': '当前代理模式无法固定 DNS，请切换为直连',
  'connection-refused': '连接被拒绝',
  'connection-reset': '连接被重置',
  'certificate-invalid': '证书校验失败',
  'too-many-redirects': '重定向次数过多',
  'invalid-redirect': '重定向地址无效',
  'request-failed': '请求失败'
}

function labelOf(map, code) {
  return map[code] || code || '未知错误'
}

async function runDns(params) {
  const result = await lookupDns({ host: params.host, type: params.type || 'A' }, { publicOnly: true })
  if (!result.success) {
    return {
      success: false,
      error: `DNS 查询失败：${labelOf(DNS_ERROR_LABELS, result.error)}`,
      metadata: { action: 'dns', ...result }
    }
  }
  const lines = [`${result.type} ${result.host} · ${result.duration} 毫秒`]
  if (!result.records.length) {
    lines.push('未查询到记录')
  } else {
    for (const record of result.records) {
      const extra = []
      if (record.ttl !== null) extra.push(`TTL ${record.ttl}s`)
      if (record.priority !== null) extra.push(`优先级 ${record.priority}`)
      lines.push(`${record.value}${extra.length ? ` · ${extra.join(' · ')}` : ''}`)
    }
  }
  if (result.truncated) lines.push(`记录过多，仅返回前 ${DNS_RECORD_LIMIT} 条`)
  return { success: true, content: lines.join('\n'), metadata: { action: 'dns', ...result } }
}

async function runPort(params) {
  const result = await probePort(
    { host: params.host, port: params.port, timeoutMs: params.timeout_ms },
    { publicOnly: true }
  )
  if (!result.success) {
    return {
      success: false,
      error: `端口探测失败：${labelOf(PORT_ERROR_LABELS, result.error)}`,
      metadata: { action: 'port', ...result }
    }
  }
  const lines = [`${result.reachable ? '端口可达' : '端口不可达'}：${result.host}:${result.port}`]
  if (result.address) lines.push(`解析地址：${result.address}`)
  if (result.latencyMs !== null) lines.push(`耗时：${result.latencyMs} 毫秒`)
  if (!result.reachable) lines.push(`原因：${labelOf(PORT_ERROR_LABELS, result.error)}`)
  return { success: true, content: lines.join('\n'), metadata: { action: 'port', ...result } }
}

async function runHeaders(params) {
  const result = await checkHeaders(
    { url: params.url, method: params.method || 'HEAD', timeoutMs: params.timeout_ms },
    { publicOnly: true }
  )
  if (!result.success) {
    return {
      success: false,
      error: `请求头检查失败：${labelOf(HEADER_ERROR_LABELS, result.error)}`,
      metadata: { action: 'headers', ...result }
    }
  }
  const names = new Set(result.headers.map((header) => header.name))
  const present = HEADER_CHECK_SECURITY_HEADERS.filter((name) => names.has(name))
  const missing = HEADER_CHECK_SECURITY_HEADERS.filter((name) => !names.has(name))
  const lines = [
    `HTTP ${result.status}${result.statusText ? ` ${result.statusText}` : ''} · ${result.url}`,
    `重定向：${result.redirected ? `${result.redirects} 次` : '无'} · 耗时 ${result.duration} 毫秒`,
    '',
    '响应头：'
  ]
  for (const header of result.headers) lines.push(`${header.name}: ${header.value}`)
  if (result.headersTruncated) lines.push(`响应头过多，仅展示前 ${result.headers.length} 项`)
  lines.push('', `安全响应头：${present.length ? present.join(', ') : '未检测到常见安全响应头'}`)
  return {
    success: true,
    content: lines.join('\n'),
    metadata: {
      action: 'headers',
      ...result,
      securityHeaders: { present, missing }
    }
  }
}

export default async function handler(params: any = {}, _runtime: any = {}) {
  const action = String(params?.action || '').trim()
  try {
    if (action === 'dns') return await runDns(params)
    if (action === 'port') return await runPort(params)
    if (action === 'headers') return await runHeaders(params)
    return { success: false, error: `不支持的 action：${action || '（空）'}` }
  } catch (error) {
    return { success: false, error: error?.message || String(error) }
  }
}
