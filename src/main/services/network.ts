// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import { Readable } from 'node:stream'
import { t } from './i18n'
import { normalizeNetworkConfig, isHttpUrl } from '../../shared/network'

const NET_PARTITION = 'ntb-net'
const LOCAL_NO_PROXY = ['localhost', '127.0.0.1', '::1']

let networkConfig = normalizeNetworkConfig()
let proxyEnv: any = {}
let netSession = null
let electronNet = null
let sessionPromise = null

async function loadNetSession() {
  if (netSession) return netSession
  // vitest / 非 Electron 环境没有 session，走原生 fetch / http(s) 回退
  if (!process.versions.electron) return null
  if (!sessionPromise) {
    sessionPromise = import('electron')
      .then((electron) => {
        netSession = electron.session?.fromPartition(NET_PARTITION) || null
        electronNet = electron.net || null
        return netSession
      })
      .catch(() => null)
  }
  return sessionPromise
}

function buildNoProxy(bypass) {
  const entries = String(bypass || '')
    .split(/[,\s;]+/)
    .map((item) => item.trim())
    .filter(Boolean)
  const hasLocal = entries.some((item) => item.toLowerCase() === '<local>')
  const rest = entries.filter((item) => item.toLowerCase() !== '<local>')
  return [...(hasLocal ? LOCAL_NO_PROXY : []), ...rest].join(',')
}

function buildProxyEnv(proxy) {
  // 子进程工具（npx/uvx 等）只认环境变量，且大小写两种拼写都常见
  if (!proxy || proxy.mode === 'system') return {}
  if (proxy.mode === 'direct') {
    return {
      HTTP_PROXY: '',
      HTTPS_PROXY: '',
      ALL_PROXY: '',
      http_proxy: '',
      https_proxy: '',
      all_proxy: ''
    }
  }
  if (!proxy.url) return {}
  const noProxy = buildNoProxy(proxy.bypass)
  return {
    HTTP_PROXY: proxy.url,
    HTTPS_PROXY: proxy.url,
    ALL_PROXY: proxy.url,
    NO_PROXY: noProxy,
    http_proxy: proxy.url,
    https_proxy: proxy.url,
    all_proxy: proxy.url,
    no_proxy: noProxy
  }
}

export async function applyNetworkConfig(config) {
  networkConfig = normalizeNetworkConfig(config?.network)
  proxyEnv = buildProxyEnv(networkConfig.proxy)
  const ses = await loadNetSession()
  if (!ses) return networkConfig
  const proxy = networkConfig.proxy
  if (proxy.mode === 'manual') {
    await ses.setProxy({ mode: 'fixed_servers', proxyRules: proxy.url, proxyBypassRules: proxy.bypass })
  } else {
    await ses.setProxy({ mode: proxy.mode === 'direct' ? 'direct' : 'system' })
  }
  return networkConfig
}

export function getNetworkConfig() {
  return networkConfig
}

export function getNetworkEnv() {
  return { ...proxyEnv }
}

export async function netFetch(url, options: any = {}) {
  const ses = await loadNetSession()
  if (ses?.fetch) return ses.fetch(url, options)
  return fetch(url, options)
}

function normalizePinnedAddresses(addresses) {
  if (!Array.isArray(addresses) || addresses.length === 0) {
    throw new Error('缺少已校验的固定解析地址')
  }
  return addresses.map((item) => {
    const address = String(item?.address || '').trim()
    const detected = net.isIP(address)
    const family = Number(item?.family) || detected
    if (!detected || (family !== 4 && family !== 6) || family !== detected) {
      throw new Error(`固定解析地址无效：${address || '空'}`)
    }
    return { address, family }
  })
}

// Url 中的主机名继续用于 Host 与 TLS SNI，实际连接只使用这里给出的地址；
// 这样校验过的解析结果与连接目标保持一致，DNS 在请求前再次变化也无法影响连接。
export function createPinnedLookup(addresses) {
  const pinned = normalizePinnedAddresses(addresses)
  return (hostname, options, callback) => {
    let lookupOptions = options
    if (typeof lookupOptions === 'function') {
      callback = lookupOptions
      lookupOptions = {}
    }
    if (lookupOptions?.all) {
      callback(
        null,
        pinned.map((item) => ({ ...item }))
      )
      return
    }
    callback(null, pinned[0].address, pinned[0].family)
  }
}

async function resolveActiveProxy(url) {
  const proxy = networkConfig.proxy
  if (proxy.mode === 'direct') return ''
  if (proxy.mode === 'manual') return proxy.url || ''
  if (proxy.mode !== 'system') return ''
  const ses = await loadNetSession()
  if (!ses?.resolveProxy) return ''
  let result
  try {
    result = await ses.resolveProxy(url)
  } catch {
    return ''
  }
  const rule = String(result || '')
    .split(';')
    .map((item) => item.trim())
    .find(Boolean)
  if (!rule || /^DIRECT$/i.test(rule)) return ''
  return rule
}

function buildPinnedResponse(request, response) {
  const status = response.statusCode || 0
  const noBody = request.method === 'HEAD' || status === 204 || status === 205 || status === 304
  const body = noBody ? null : Readable.toWeb(response)
  const result = new Response(body, {
    status,
    statusText: response.statusMessage || '',
    headers: response.headers
  })
  try {
    Object.defineProperty(result, 'url', { value: request.url, configurable: true })
  } catch {
    // Response.url 只读时忽略，调用方仍可持有原始 URL
  }
  return result
}

// 仅供已经完成主机校验的调用方使用。传入 addresses 后，底层 http(s) 栈不会再解析域名，
// 而是通过自定义 lookup 连接这些地址；代理模式下无法保证固定 IP，因此明确拒绝。
export async function netFetchPinned(url, options: any = {}) {
  const { addresses, ...requestOptions } = options
  const pinned = normalizePinnedAddresses(addresses)
  let target
  try {
    target = new URL(url)
  } catch {
    throw new Error('URL 格式无效')
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    throw new Error('仅支持 http/https 地址')
  }

  const activeProxy = await resolveActiveProxy(target.href)
  if (activeProxy) {
    throw new Error(t('当前网络代理无法固定 DNS，请先在设置 → 网络中将代理切换为直连'))
  }

  const method = String(requestOptions.method || 'GET').toUpperCase()
  const headers = { ...(requestOptions.headers || {}) }
  if (!Object.keys(headers).some((key) => key.toLowerCase() === 'accept-encoding')) {
    headers['accept-encoding'] = 'identity'
  }

  return new Promise((resolve, reject) => {
    const request = (target.protocol === 'http:' ? http : https).request(
      target,
      {
        method,
        headers,
        signal: requestOptions.signal,
        lookup: createPinnedLookup(pinned),
        // 不复用全局 Agent 的现有连接，否则可能绕过本次 lookup 使用旧连接
        agent: false
      },
      (response) => {
        try {
          resolve(buildPinnedResponse({ method, url: target.href }, response))
        } catch (error) {
          response.resume()
          reject(error)
        }
      }
    )
    request.on('error', reject)
    request.end()
  })
}

function buildRequestUrl(protocol, hostname, port, path) {
  const secure = protocol !== 'http:'
  const defaultPort = secure ? 443 : 80
  const portPart = port && Number(port) !== defaultPort ? `:${port}` : ''
  return `${secure ? 'https' : 'http'}://${hostname}${portPart}${path}`
}

function attachCancel(request) {
  // Electron 的 ClientRequest 正常写完也会走内部 destroy()，不能改写它；
  // 主动中断（停止生成/超时）统一走 cancel() → abort()
  if (request && typeof request.abort === 'function' && typeof request.cancel !== 'function') {
    request.cancel = () => request.abort()
  }
  return request
}

// 兼容 Node http/https 的 request(options, onResponse)；Electron 下走 Chromium 网络栈以复用代理
export function createRequest(protocol, options, onResponse) {
  if (!electronNet) {
    const mod = protocol === 'http:' ? http : https
    return attachCancel(mod.request(options, onResponse))
  }
  const request = electronNet.request({
    method: options.method || 'GET',
    url: buildRequestUrl(protocol, options.hostname, options.port, options.path),
    headers: options.headers || {},
    session: netSession || undefined,
    redirect: 'follow'
  })
  request.on('response', onResponse)
  return attachCancel(request)
}

export async function testNetwork(url, { timeoutMs = 10000 } = {}) {
  const started = Date.now()
  if (typeof url !== 'string' || !isHttpUrl(url.trim())) {
    return { ok: false, status: 0, elapsedMs: 0, error: t('请输入有效的 http(s) 地址') }
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await netFetch(url.trim(), {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: '*/*' }
    })
    return { ok: response.ok, status: response.status, elapsedMs: Date.now() - started }
  } catch (error) {
    const aborted = error?.name === 'AbortError' || /ERR_ABORTED/.test(error?.message || '')
    return {
      ok: false,
      status: 0,
      elapsedMs: Date.now() - started,
      error: aborted
        ? t('请求超时（{p0}s）', { p0: Math.round(timeoutMs / 1000) })
        : error?.message || t('网络请求失败')
    }
  } finally {
    clearTimeout(timer)
  }
}
