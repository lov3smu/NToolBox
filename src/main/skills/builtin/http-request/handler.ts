import { loadHttpClientState } from '../../../services/sqlite/httpClientRepository.js'
import { resolveRequestSecrets } from '../../../services/profiles.js'
import { sendHttpRequest } from '../../../services/network/httpClient.js'
import { recordActivityEvent } from '../../../services/activity/activityEvents.js'
import { parseHeaderLines } from '../../../../shared/httpClient.js'
import { findHttpEnvironment, substituteHttpVariables } from '../../../../shared/httpCollections.js'
import { buildToolGuide } from '../../../../shared/toolLinks.js'

const MAX_BODY_CHARS = 4000

function trimText(value, limit = 2048) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : ''
}

function requestLabel(method, url) {
  return `${String(method || 'GET').toUpperCase()} ${String(url || '')}`.trim()
}

function recordRequest(method, url, result) {
  const failed = !result || result.success === false
  recordActivityEvent({
    kind: 'http',
    title: requestLabel(method, url),
    body: failed ? String(result?.error || '') : `${result.status} ${result.statusText || ''}`.trim(),
    route: '/http-client',
    status: failed ? 'failed' : 'success',
    duration: Number(result?.elapsedMs) || 0
  })
}

function findRequest(state, params) {
  const requestId = trimText(params?.request_id, 120)
  const collectionName = trimText(params?.collection_name, 80)
  const requestName = trimText(params?.request_name, 80)
  for (const collection of state.collections || []) {
    for (const request of collection.requests || []) {
      if (requestId && request.id === requestId) return { collection, request }
      if (!requestId && collectionName && collection.name !== collectionName) continue
      if (!requestId && requestName && request.name !== requestName) continue
      if (!requestId && !collectionName && !requestName) continue
      return { collection, request }
    }
  }
  return null
}

function parseHeaders(headersText) {
  if (!headersText) return { ok: true, headers: {} }
  return parseHeaderLines(headersText)
}

function buildGuide(params, label) {
  const draft: any = {}
  const method = trimText(params?.method, 12).toUpperCase()
  if (method) draft.method = method
  const url = trimText(params?.url, 2000)
  if (url) draft.url = url
  const headersText = typeof params?.headers_text === 'string' ? params.headers_text.slice(0, 4000) : ''
  if (headersText) draft.headersText = headersText
  const body = typeof params?.body === 'string' ? params.body.slice(0, 20000) : ''
  if (body) draft.body = body
  return buildToolGuide('http', draft, label)
}

export default async function handler(params, context) {
  const action = String(params?.action || '').trim()
  context?.log?.debug?.(`执行 http-request Skill: action=${action}`)

  try {
    if (action === 'list_collections') {
      const state = await loadHttpClientState()
      const collections = state.collections.map((collection) => ({
        id: collection.id,
        name: collection.name,
        requests: collection.requests.map((request) => ({
          id: request.id,
          name: request.name,
          method: request.method,
          url: request.url
        }))
      }))
      const environments = state.environments.map((environment) => ({
        id: environment.id,
        name: environment.name,
        active: environment.id === state.activeEnvironmentId,
        variable_keys: Object.keys(environment.variables || {})
      }))
      const lines = collections.map((collection) => {
        const items = collection.requests.map((request) => `  - ${request.method} ${request.name} (${request.url})`)
        return `- ${collection.name}${items.length ? `\n${items.join('\n')}` : '（空）'}`
      })
      const content = collections.length
        ? `HTTP 客户端集合：\n${lines.join('\n')}`
        : 'HTTP 客户端还没有保存任何集合或请求，可以先用 guide 动作生成配置链接并在 HTTP 客户端中保存。'
      return {
        success: true,
        content: `${content}${
          environments.length
            ? `\n环境：${environments.map((env) => `${env.name}${env.active ? '（当前）' : ''}`).join('、')}`
            : ''
        }`,
        metadata: { action, collections, environments }
      }
    }

    if (action === 'describe') {
      const state = await loadHttpClientState()
      const found = findRequest(state, params)
      if (!found) {
        const guide = buildGuide(params, '打开 HTTP 客户端配置')
        return {
          success: false,
          error: '未找到对应的 HTTP 请求，可指定 request_id、collection_name 与 request_name',
          metadata: { action, guide }
        }
      }
      const { collection, request } = found
      const content = [
        `集合：${collection.name}`,
        `名称：${request.name}`,
        `${request.method} ${request.url}`,
        request.headersText ? `请求头：\n${request.headersText}` : '',
        request.body ? `请求体：\n${request.body.slice(0, MAX_BODY_CHARS)}` : ''
      ]
        .filter(Boolean)
        .join('\n')
      return {
        success: true,
        content,
        metadata: {
          action,
          collection: collection.name,
          request: {
            id: request.id,
            name: request.name,
            method: request.method,
            url: request.url,
            headersText: request.headersText,
            body: request.body,
            timeoutSeconds: request.timeoutSeconds
          }
        }
      }
    }

    if (action === 'guide') {
      const guide = buildGuide(params, '打开 HTTP 客户端并预填请求')
      if (!guide) return { success: false, error: '无法生成 HTTP 客户端链接' }
      return {
        success: true,
        content: `${guide.label}：${guide.path}`,
        metadata: { action, guide }
      }
    }

    if (action === 'send') {
      const state = await loadHttpClientState()
      const found = findRequest(state, params)
      const base = found?.request || {}
      const method = (trimText(params?.method, 12).toUpperCase() || base.method || 'GET').toUpperCase()
      const rawUrl = trimText(params?.url, 2048) || base.url || ''
      const rawHeadersText =
        typeof params?.headers_text === 'string' && params.headers_text.trim()
          ? params.headers_text
          : base.headersText || ''
      const rawBody = typeof params?.body === 'string' ? params.body : base.body || ''
      const timeoutSeconds = Number(params?.timeout_seconds) || Number(base.timeoutSeconds) || 30

      if (!rawUrl) {
        const guide = buildGuide(params, '打开 HTTP 客户端配置请求')
        return {
          success: false,
          error: '缺少请求地址 url；也可以提供 request_id 或 collection_name + request_name',
          metadata: { action, guide }
        }
      }

      const environmentName = trimText(params?.environment_name, 80)
      const environment = environmentName
        ? state.environments.find((item) => item.name === environmentName)
        : findHttpEnvironment(state, state.activeEnvironmentId)
      let url = rawUrl
      let headersText = rawHeadersText
      let body = rawBody
      if (environment) {
        const vars = environment.variables || {}
        const results = [
          substituteHttpVariables(url, vars),
          substituteHttpVariables(headersText, vars),
          substituteHttpVariables(body, vars)
        ]
        const missing = [...new Set(results.flatMap((item) => item.missing))]
        if (missing.length) {
          return {
            success: false,
            error: `环境「${environment.name}」缺少变量：${missing.join('、')}`
          }
        }
        ;[url, headersText, body] = results.map((item) => item.value)
      }

      const parsedHeaders = parseHeaders(headersText)
      if (!parsedHeaders.ok) {
        return {
          success: false,
          error:
            parsedHeaders.error === 'headers-too-many'
              ? '请求头数量过多'
              : `请求头格式无效，应为「名称: 值」（第 ${parsedHeaders.line || 1} 行）`
        }
      }

      const resolved = await resolveRequestSecrets({ url, headers: parsedHeaders.headers, body })
      if (!resolved.ok) {
        const guide = buildGuide(
          {
            method,
            url,
            headers_text: headersText,
            body
          },
          '打开 HTTP 客户端并解锁凭据'
        )
        return { success: false, error: resolved.error, metadata: { action, guide } }
      }

      const payload = {
        method,
        url: resolved.request.url,
        headers: resolved.request.headers,
        body: resolved.request.body,
        timeoutMs: Math.min(120, Math.max(1, Math.round(timeoutSeconds))) * 1000
      }
      const result = await sendHttpRequest(payload)
      recordRequest(method, rawUrl, result)

      if (!result.success) {
        return {
          success: false,
          error: result.error || 'HTTP 请求失败',
          metadata: {
            action,
            request: { method, url: rawUrl },
            status: result.status,
            elapsedMs: result.elapsedMs,
            guide: buildGuide(
              { method, url: rawUrl, headers_text: rawHeadersText, body: rawBody },
              '在 HTTP 客户端中查看请求'
            )
          }
        }
      }

      const responseBody = String(result.body || '')
      const shownBody =
        responseBody.length > MAX_BODY_CHARS ? `${responseBody.slice(0, MAX_BODY_CHARS)}\n…（已截断）` : responseBody
      const headerLines = Object.entries(result.headers || {})
        .slice(0, 20)
        .map(([key, value]) => `${key}: ${value}`)
      return {
        success: true,
        content: [
          `${method} ${rawUrl}`,
          `状态：HTTP ${result.status} ${result.statusText || ''}`.trim(),
          `耗时：${result.elapsedMs} ms · 大小：${result.size} B${result.truncated ? '（响应已截断）' : ''}`,
          headerLines.length ? `响应头：\n${headerLines.join('\n')}` : '',
          shownBody ? `响应体：\n${shownBody}` : '响应体为空'
        ]
          .filter(Boolean)
          .join('\n'),
        metadata: {
          action,
          request: { method, url: rawUrl },
          status: result.status,
          statusText: result.statusText,
          ok: result.ok,
          contentType: result.contentType,
          size: result.size,
          truncated: result.truncated,
          elapsedMs: result.elapsedMs,
          environment: environment?.name || ''
        }
      }
    }

    return { success: false, error: `未知的操作类型：${action}` }
  } catch (error) {
    return { success: false, error: error?.message || String(error) }
  }
}
