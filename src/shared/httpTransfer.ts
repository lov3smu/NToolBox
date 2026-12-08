import {
  HTTP_COLLECTION_LIMITS,
  createHttpItemId,
  normalizeHttpClientState,
  normalizeHttpCollection,
  normalizeHttpEnvironment,
  normalizeHttpRequest,
  substituteHttpVariables
} from './httpCollections.js'
import { parseHeaderLines } from './httpClient.js'

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const OPENAPI_HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options']

export function base64EncodeText(text) {
  const bytes: any[] = []
  for (const char of String(text || '')) {
    const code = char.codePointAt(0)
    if (code < 0x80) bytes.push(code)
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
    else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
    } else {
      bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
    }
  }
  let output = ''
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index]
    const second = bytes[index + 1]
    const third = bytes[index + 2]
    output += BASE64_CHARS[first >> 2]
    output += BASE64_CHARS[((first & 3) << 4) | ((second ?? 0) >> 4)]
    output += second === undefined ? '=' : BASE64_CHARS[((second & 15) << 2) | ((third ?? 0) >> 6)]
    output += third === undefined ? '=' : BASE64_CHARS[third & 63]
  }
  return output
}

function hasHeader(headersText, name) {
  const target = String(name || '').toLowerCase()
  return String(headersText || '')
    .split(/\r?\n/)
    .some((line) => line.slice(0, line.indexOf(':')).trim().toLowerCase() === target && line.includes(':'))
}

function appendHeader(headersText, line) {
  return headersText ? `${headersText}\n${line}` : line
}

function requestToDraft(request) {
  const normalized = normalizeHttpRequest({
    name: request.name || '',
    method: request.method,
    url: request.url,
    headersText: request.headersText,
    body: request.body,
    timeoutSeconds: request.timeoutSeconds
  })
  if (!normalized) return null
  return normalized
}

function postmanUrlToRaw(url) {
  if (typeof url === 'string') return url.trim()
  if (!url || typeof url !== 'object') return ''
  if (typeof url.raw === 'string' && url.raw.trim()) return url.raw.trim()
  const protocol = typeof url.protocol === 'string' && url.protocol ? `${url.protocol}://` : ''
  const host = Array.isArray(url.host) ? url.host.join('.') : typeof url.host === 'string' ? url.host : ''
  const port = url.port ? `:${url.port}` : ''
  let path = Array.isArray(url.path) ? url.path.join('/') : typeof url.path === 'string' ? url.path : ''
  if (path && !path.startsWith('/')) path = `/${path}`
  const query = Array.isArray(url.query)
    ? url.query
        .filter((entry) => entry && entry.key && !entry.disabled)
        .map((entry) => `${entry.key}=${entry.value ?? ''}`)
        .join('&')
    : ''
  const base = host ? `${protocol}${host}${port}${path}` : path
  return `${base}${query ? `?${query}` : ''}`.trim()
}

function postmanHeadersToText(bodyHeaders, authHeader) {
  const lines: any[] = []
  for (const header of Array.isArray(bodyHeaders) ? bodyHeaders : []) {
    if (!header || header.disabled) continue
    const key = String(header.key || '').trim()
    if (!key) continue
    lines.push(`${key}: ${String(header.value ?? '')}`)
  }
  let text = lines.join('\n')
  if (authHeader && !hasHeader(text, 'authorization')) text = appendHeader(text, authHeader)
  return text
}

function postmanAuthHeader(auth) {
  if (!auth || typeof auth !== 'object') return ''
  if (auth.type === 'bearer') {
    const entries = Array.isArray(auth.bearer) ? auth.bearer : []
    const token = entries.find((entry) => entry?.key === 'token')?.value
    return token ? `Authorization: Bearer ${token}` : ''
  }
  if (auth.type === 'basic') {
    const entries = Array.isArray(auth.basic) ? auth.basic : []
    const username = entries.find((entry) => entry?.key === 'username')?.value ?? ''
    const password = entries.find((entry) => entry?.key === 'password')?.value ?? ''
    return `Authorization: Basic ${base64EncodeText(`${username}:${password}`)}`
  }
  return ''
}

function postmanBodyToText(body) {
  if (!body || typeof body !== 'object') return ''
  if (body.mode === 'raw') return String(body.raw || '')
  if (body.mode === 'urlencoded' || body.mode === 'formdata') {
    const entries = body.mode === 'urlencoded' ? body.urlencoded : body.formdata
    return (Array.isArray(entries) ? entries : [])
      .filter((entry) => entry && entry.key && !entry.disabled && entry.type !== 'file')
      .map((entry) => `${entry.key}=${entry.value ?? ''}`)
      .join('&')
  }
  if (body.mode === 'graphql') {
    const query = typeof body.graphql?.query === 'string' ? body.graphql.query : ''
    let variables = body.graphql?.variables
    if (typeof variables === 'string') {
      try {
        variables = JSON.parse(variables)
      } catch {
        variables = undefined
      }
    }
    return JSON.stringify(variables === undefined ? { query } : { query, variables })
  }
  return ''
}

function postmanRequestToDraft(item) {
  const request = item?.request && typeof item.request === 'object' ? item.request : {}
  const url = postmanUrlToRaw(request.url)
  if (!url) return null
  const method = String(request.method || 'GET').toUpperCase()
  let headersText = postmanHeadersToText(request.header, postmanAuthHeader(request.auth))
  const body = method === 'GET' || method === 'HEAD' ? '' : postmanBodyToText(request.body)
  if (body && request.body?.mode === 'urlencoded' && !hasHeader(headersText, 'content-type')) {
    headersText = appendHeader(headersText, 'Content-Type: application/x-www-form-urlencoded')
  }
  return requestToDraft({
    name: String(item?.name || ''),
    method,
    url,
    headersText,
    body,
    timeoutSeconds: 30
  })
}

function collectPostmanItems(items, requests, errors) {
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || typeof item !== 'object') continue
    if (Array.isArray(item.item)) {
      collectPostmanItems(item.item, requests, errors)
      continue
    }
    if (!item.request) continue
    const draft = postmanRequestToDraft(item)
    if (draft) requests.push(draft)
    else errors.push(String(item.name || ''))
  }
}

function importPostmanDocument(doc) {
  if (!doc || typeof doc !== 'object' || !doc.info || !Array.isArray(doc.item)) return null
  const rootName = String(doc.info.name || '').trim() || 'Postman'
  const collections: any[] = []
  const errors: any[] = []
  const rootRequests: any[] = []
  for (const item of doc.item) {
    if (!item || typeof item !== 'object') continue
    if (Array.isArray(item.item)) {
      const requests: any[] = []
      collectPostmanItems(item.item, requests, errors)
      if (!requests.length) continue
      const collection = normalizeHttpCollection({ name: item.name || rootName, requests })
      if (collection) collections.push(collection)
      continue
    }
    if (item.request) {
      const draft = postmanRequestToDraft(item)
      if (draft) rootRequests.push(draft)
      else errors.push(String(item.name || ''))
    }
  }
  if (rootRequests.length) {
    const collection = normalizeHttpCollection({ name: rootName, requests: rootRequests })
    if (collection) collections.unshift(collection)
  }

  const environments: any[] = []
  const variables: any = {}
  for (const variable of Array.isArray(doc.variable) ? doc.variable : []) {
    if (!variable || typeof variable.key !== 'string') continue
    const key = variable.key.trim()
    if (!key) continue
    variables[key] = String(variable.value ?? '')
  }
  if (Object.keys(variables).length) {
    const environment = normalizeHttpEnvironment({ name: `${rootName} 变量`, variables })
    if (environment) environments.push(environment)
  }
  return { collections, environments, errors }
}

function openApiBaseUrl(doc) {
  const server = Array.isArray(doc?.servers) ? doc.servers[0] : null
  let base = typeof server?.url === 'string' ? server.url.trim() : ''
  if (!base) {
    const scheme = Array.isArray(doc?.schemes) && doc.schemes[0] ? String(doc.schemes[0]) : 'https'
    const host = typeof doc?.host === 'string' ? doc.host.trim() : ''
    if (host) base = `${scheme}://${host}${String(doc.basePath || '')}`
  }
  return base.replace(/\/+$/, '')
}

function exampleValue(parameter) {
  if (!parameter || typeof parameter !== 'object') return undefined
  if (parameter.example !== undefined) return parameter.example
  if (parameter.schema && typeof parameter.schema === 'object') {
    if (parameter.schema.example !== undefined) return parameter.schema.example
    if (parameter.schema.default !== undefined) return parameter.schema.default
  }
  return undefined
}

function stringifyExample(value) {
  if (value === undefined) return ''
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2)
}

function openApiParametersToRequest(parameters) {
  const headers: any[] = []
  const query: any[] = []
  for (const parameter of Array.isArray(parameters) ? parameters : []) {
    if (!parameter || typeof parameter !== 'object' || parameter.in === 'body') continue
    const name = typeof parameter.name === 'string' ? parameter.name.trim() : ''
    const value = exampleValue(parameter)
    if (!name || value === undefined) continue
    if (parameter.in === 'header') headers.push(`${name}: ${stringifyExample(value)}`)
    else if (parameter.in === 'query') query.push(`${name}=${encodeURIComponent(stringifyExample(value))}`)
  }
  return { headers, query }
}

function openApiRequestBody(operation, isV3) {
  if (!operation || typeof operation !== 'object') return ''
  if (isV3) {
    const content = operation.requestBody?.content
    const jsonContent = content && typeof content === 'object' ? content['application/json'] : null
    if (jsonContent) {
      if (jsonContent.example !== undefined) return stringifyExample(jsonContent.example)
      if (jsonContent.schema?.example !== undefined) return stringifyExample(jsonContent.schema.example)
    }
    return ''
  }
  const body = (Array.isArray(operation.parameters) ? operation.parameters : []).find(
    (parameter) => parameter?.in === 'body'
  )
  return body?.schema?.example !== undefined ? stringifyExample(body.schema.example) : ''
}

function importOpenApiDocument(doc) {
  if (!doc || typeof doc !== 'object') return null
  const isV3 = typeof doc.openapi === 'string'
  const isV2 = String(doc.swagger || '') === '2.0'
  if (!isV3 && !isV2) return null

  const name = String(doc.info?.title || '').trim() || (isV3 ? 'OpenAPI' : 'Swagger')
  const baseUrl = openApiBaseUrl(doc)
  const errors: any[] = []
  const requests: any[] = []
  for (const [pathName, pathItem] of Object.entries(doc.paths && typeof doc.paths === 'object' ? doc.paths : {})) {
    if (!pathItem || typeof pathItem !== 'object') continue
    for (const method of OPENAPI_HTTP_METHODS) {
      const operation: any = pathItem[method]
      if (!operation || typeof operation !== 'object') continue
      const item: any = pathItem
      const parameters = [
        ...(Array.isArray(item.parameters) ? item.parameters : []),
        ...(Array.isArray(operation.parameters) ? operation.parameters : [])
      ]
      const { headers, query } = openApiParametersToRequest(parameters)
      const url = `${baseUrl}${pathName}${query.length ? `?${query.join('&')}` : ''}`
      const body = openApiRequestBody(operation, isV3)
      let headersText = headers.join('\n')
      if (body && !hasHeader(headersText, 'content-type')) {
        headersText = appendHeader(headersText, 'Content-Type: application/json')
      }
      const draft = requestToDraft({
        method: method.toUpperCase(),
        url,
        headersText,
        body,
        timeoutSeconds: 30
      })
      if (draft) {
        draft.name = String(operation.summary || operation.operationId || `${method.toUpperCase()} ${pathName}`)
        draft.name = draft.name.slice(0, HTTP_COLLECTION_LIMITS.nameLength)
        requests.push(draft)
      } else {
        errors.push(`${method.toUpperCase()} ${pathName}`)
      }
    }
  }
  const collection = normalizeHttpCollection({ name, requests })
  return { collections: collection ? [collection] : [], environments: [], errors }
}

function importBackupDocument(doc) {
  if (!doc || typeof doc !== 'object') return null
  if (doc.type === 'ntoolbox-http-client' && doc.state) {
    const state = normalizeHttpClientState(doc.state)
    return { collections: state.collections, environments: state.environments, errors: [] }
  }
  if (Array.isArray(doc.collections) || Array.isArray(doc.environments)) {
    const state = normalizeHttpClientState(doc)
    return { collections: state.collections, environments: state.environments, errors: [] }
  }
  return null
}

export function parseHttpImportText(text) {
  const source = typeof text === 'string' ? text.trim() : ''
  if (!source) return { ok: false, error: '文件内容为空' }
  if (/^curl(\.exe)?\s/i.test(source)) return { ok: false, error: 'cURL 命令请使用「导入 cURL」' }
  let doc
  try {
    doc = JSON.parse(source)
  } catch {
    if (/^(openapi|swagger)\s*:/i.test(source)) {
      return { ok: false, error: '暂不支持 YAML 格式，请导出为 JSON 后再导入' }
    }
    return { ok: false, error: '文件不是有效的 JSON' }
  }
  const backup = importBackupDocument(doc)
  if (backup) return { ok: true, format: 'ntoolbox', ...backup }
  const postman = importPostmanDocument(doc)
  if (postman) return { ok: true, format: 'postman', ...postman }
  const openapi = importOpenApiDocument(doc)
  if (openapi) return { ok: true, format: 'openapi', ...openapi }
  return { ok: false, error: '无法识别的文件格式（支持 NToolBox 备份、Postman 集合、OpenAPI JSON）' }
}

export function summarizeHttpTransfer(payload) {
  const collections = Array.isArray(payload?.collections) ? payload.collections : []
  const environments = Array.isArray(payload?.environments) ? payload.environments : []
  return {
    collections: collections.length,
    requests: collections.reduce(
      (total, collection) => total + (Array.isArray(collection.requests) ? collection.requests.length : 0),
      0
    ),
    environments: environments.length,
    errors: Array.isArray(payload?.errors) ? payload.errors.length : 0
  }
}

export function mergeHttpTransferState(currentState, imported) {
  const state = normalizeHttpClientState(currentState)
  const collections = Array.isArray(imported?.collections) ? imported.collections : []
  const environments = Array.isArray(imported?.environments) ? imported.environments : []
  let addedCollections = 0
  let addedRequests = 0
  let addedEnvironments = 0
  let skipped = 0

  for (const collection of collections) {
    if (state.collections.length >= HTTP_COLLECTION_LIMITS.collections) {
      skipped += 1
      continue
    }
    const existingNames = new Set(state.collections.map((item) => item.name))
    let name = collection.name
    let suffix = 2
    while (existingNames.has(name)) {
      name = `${collection.name.slice(0, HTTP_COLLECTION_LIMITS.nameLength - 4)} (${suffix})`
      suffix += 1
    }
    const requests = collection.requests.map((request) => ({ ...request, id: createHttpItemId('req') }))
    state.collections.push({ id: createHttpItemId('col'), name, requests })
    addedCollections += 1
    addedRequests += requests.length
  }

  for (const environment of environments) {
    if (state.environments.length >= HTTP_COLLECTION_LIMITS.environments) {
      skipped += 1
      continue
    }
    const existing = state.environments.find((item) => item.name === environment.name)
    if (existing) {
      existing.variables = { ...existing.variables, ...environment.variables }
      addedEnvironments += 1
      continue
    }
    state.environments.push({ ...environment, id: createHttpItemId('env') })
    addedEnvironments += 1
  }

  if (!state.activeEnvironmentId && state.environments.length) {
    state.activeEnvironmentId = state.environments[0].id
  }
  return { state, addedCollections, addedRequests, addedEnvironments, skipped }
}

export function buildPostmanDocument(collections) {
  const items: any[] = []
  for (const collection of Array.isArray(collections) ? collections : []) {
    const folderItems: any[] = []
    for (const request of collection.requests) {
      const header: any[] = []
      for (const line of String(request.headersText || '').split(/\r?\n/)) {
        const separator = line.indexOf(':')
        if (separator <= 0) continue
        const key = line.slice(0, separator).trim()
        if (!key) continue
        header.push({ key, value: line.slice(separator + 1).trim() })
      }
      const bodyText = request.method === 'GET' || request.method === 'HEAD' ? '' : String(request.body || '')
      folderItems.push({
        name: request.name,
        request: {
          method: request.method,
          header,
          url: { raw: request.url },
          ...(bodyText ? { body: { mode: 'raw', raw: bodyText } } : {})
        }
      })
    }
    items.push({ name: collection.name, item: folderItems })
  }
  return {
    info: {
      name: 'NToolBox HTTP',
      schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'
    },
    item: items
  }
}

function quoteShell(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`
}

export function buildCurlCommand(request, options: any = {}) {
  const method = String(request?.method || 'GET').toUpperCase()
  const variables = options.variables && typeof options.variables === 'object' ? options.variables : null
  const resolve = (text) => (variables ? substituteHttpVariables(text, variables).value : String(text ?? ''))
  const url = resolve(request?.url).trim()
  if (!url) return ''
  const parts = [`curl -X ${method}`, quoteShell(url)]
  const parsed = parseHeaderLines(resolve(request?.headersText))
  if (parsed.ok) {
    for (const [name, value] of Object.entries(parsed.headers)) {
      parts.push(`-H ${quoteShell(`${name}: ${value}`)}`)
    }
  }
  const body = method === 'GET' || method === 'HEAD' ? '' : resolve(request?.body)
  if (body) parts.push(`--data-raw ${quoteShell(body)}`)
  const timeout = Math.min(120, Math.max(1, Math.round(Number(request?.timeoutSeconds)) || 30))
  parts.push(`--max-time ${timeout}`)
  return parts.join(' \\\n  ')
}

function openApiTemplateToken(name) {
  return (
    String(name)
      .trim()
      .replace(/\{\{\s*([^{}\n]+?)\s*\}\}/g, '$1')
      .replace(/[^A-Za-z0-9_.-]/g, '_') || 'var'
  )
}

function openApiPathTemplate(text) {
  return String(text || '').replace(/\{\{\s*([^{}\n]+?)\s*\}\}/g, (_, name) => `{${openApiTemplateToken(name)}}`)
}

function openApiQueryPairs(search) {
  const pairs: any[] = []
  for (const chunk of String(search || '')
    .replace(/^\?/, '')
    .split('&')) {
    if (!chunk) continue
    const separator = chunk.indexOf('=')
    const rawName = separator >= 0 ? chunk.slice(0, separator) : chunk
    const rawValue = separator >= 0 ? chunk.slice(separator + 1) : ''
    let name = rawName
    try {
      name = decodeURIComponent(rawName)
    } catch {
      // 非法百分号编码时保留原始文本
    }
    name = name.trim()
    if (!name) continue
    pairs.push({ name, value: rawValue })
  }
  return pairs
}

function buildOpenApiRequestBody(request, mediaTypeOverride) {
  const body = String(request?.body || '')
  if (!body) return null
  let mediaType = mediaTypeOverride
  if (!mediaType) {
    try {
      JSON.parse(body)
      mediaType = 'application/json'
    } catch {
      mediaType = 'text/plain'
    }
  }
  let example = body
  if (mediaType === 'application/json') {
    try {
      example = JSON.parse(body)
    } catch {
      example = body
    }
  }
  return { mediaType, example }
}

function openApiOperationIdTick(base, used) {
  let value = base || 'request'
  let suffix = 2
  while (used.has(value)) {
    value = `${base}_${suffix}`
    suffix += 1
  }
  used.add(value)
  return value
}

function slugify(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

export function buildOpenApiDocument(collections, options: any = {}) {
  const title = typeof options.title === 'string' && options.title.trim() ? options.title.trim() : 'NToolBox HTTP'
  const document: any = {
    openapi: '3.0.3',
    info: {
      title,
      version: typeof options.version === 'string' && options.version.trim() ? options.version.trim() : '1.0.0',
      description: 'Exported from NToolBox HTTP client'
    },
    paths: {}
  }
  const usedOperationIds = new Set()
  const usedKeys = new Set()
  let rootServer = ''

  for (const collection of Array.isArray(collections) ? collections : []) {
    const collectionName = typeof collection?.name === 'string' ? collection.name : ''
    for (const request of Array.isArray(collection?.requests) ? collection.requests : []) {
      const method = String(request?.method || 'GET').toLowerCase()
      if (!OPENAPI_HTTP_METHODS.includes(method)) continue
      const rawUrl = String(request?.url || '').trim()
      if (!rawUrl) continue

      const match = rawUrl.match(/^(https?:\/\/[^/?#]+)([^#]*)$/i)
      const server = match ? match[1] : ''
      const rest = match ? match[2] || '/' : rawUrl
      const queryIndex = rest.indexOf('?')
      const rawPath = queryIndex >= 0 ? rest.slice(0, queryIndex) : rest
      const query = queryIndex >= 0 ? rest.slice(queryIndex) : ''
      let pathKey = openApiPathTemplate(rawPath || '/')
      if (!pathKey.startsWith('/')) pathKey = `/${pathKey}`
      if (usedKeys.has(`${method} ${pathKey}`)) continue
      usedKeys.add(`${method} ${pathKey}`)

      const parameters: any[] = []
      for (const name of pathKey.matchAll(/\{([^{}]+)\}/g)) {
        parameters.push({ name: name[1], in: 'path', required: true, schema: { type: 'string' } })
      }
      const seenQuery = new Set()
      for (const pair of openApiQueryPairs(query)) {
        const name = openApiTemplateToken(pair.name)
        if (seenQuery.has(name)) continue
        seenQuery.add(name)
        parameters.push({ name, in: 'query', schema: { type: 'string' }, example: pair.value })
      }
      const parsedHeaders: any = parseHeaderLines(String(request?.headersText || ''))
      let contentType = ''
      if (parsedHeaders.ok) {
        for (const [name, value] of Object.entries(parsedHeaders.headers)) {
          if (name.toLowerCase() === 'content-type') contentType = String(value).split(';')[0].trim()
          parameters.push({ name, in: 'header', schema: { type: 'string' }, example: value })
        }
      }

      const operation: any = {
        tags: collectionName ? [collectionName] : [],
        summary: String(request?.name || `${method.toUpperCase()} ${pathKey}`),
        operationId: openApiOperationIdTick(
          slugify(`${method}_${collectionName}_${request?.name || pathKey}`),
          usedOperationIds
        ),
        responses: { 200: { description: 'Successful response' } }
      }
      if (parameters.length) operation.parameters = parameters
      if (method !== 'get' && method !== 'head') {
        const body = buildOpenApiRequestBody(request, contentType)
        if (body) operation.requestBody = { content: { [body.mediaType]: { example: body.example } } }
      }
      if (server) {
        operation.servers = [{ url: server }]
        if (!rootServer) rootServer = server
      }

      document.paths[pathKey] = document.paths[pathKey] || {}
      document.paths[pathKey][method] = operation
    }
  }

  if (rootServer) document.servers = [{ url: rootServer }]
  return document
}

function tokenizeCurlCommand(text) {
  const tokens: any[] = []
  let current = ''
  let quote = ''
  let started = false
  const source = String(text || '')
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (quote) {
      if (char === quote) {
        quote = ''
        continue
      }
      if (char === '\\' && quote === '"' && index + 1 < source.length) {
        current += source[index + 1]
        index += 1
        continue
      }
      current += char
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      started = true
      continue
    }
    if (char === '\\' && source[index + 1] === '\n') {
      index += 1
      continue
    }
    if (char === '\\' && source[index + 1] === '\r' && source[index + 2] === '\n') {
      index += 2
      continue
    }
    if (/\s/.test(char)) {
      if (started) {
        tokens.push(current)
        current = ''
        started = false
      }
      continue
    }
    current += char
    started = true
  }
  if (started) tokens.push(current)
  return tokens
}

function appendQuery(url, pairs) {
  if (!pairs.length) return url
  const separator = url.includes('?') ? '&' : '?'
  return `${url}${separator}${pairs.join('&')}`
}

export function parseCurlCommand(text) {
  const tokens = tokenizeCurlCommand(String(text || '').replace(/^\s*[$>]\s*/, ''))
  if (!tokens.length || !/^curl(\.exe)?$/i.test(tokens[0])) {
    return { ok: false, error: '命令需要以 curl 开头' }
  }
  let method = ''
  let url = ''
  let timeoutSeconds = 30
  let getMode = false
  const headers: any[] = []
  const dataParts: any[] = []
  const warnings: any[] = []

  const valueToken = (index, flag) => {
    const value = tokens[index + 1]
    if (value === undefined) {
      warnings.push(flag)
      return null
    }
    return value
  }

  for (let index = 1; index < tokens.length; index += 1) {
    const token = tokens[index]
    if (!token.startsWith('-')) {
      if (!url) url = token
      continue
    }
    if (token === '--url') {
      const value = valueToken(index, token)
      if (value !== null) {
        url = value
        index += 1
      }
      continue
    }
    if (token.startsWith('-X') || token === '--request') {
      const value = token.startsWith('-X') && token.length > 2 ? token.slice(2) : valueToken(index, token)
      if (typeof value === 'string') {
        method = value.toUpperCase()
        if (!token.startsWith('-X') || token.length <= 2) index += 1
      }
      continue
    }
    if (token === '-H' || token === '--header') {
      const value = valueToken(index, token)
      if (value !== null) {
        headers.push(value)
        index += 1
      }
      continue
    }
    if (['-d', '--data', '--data-raw', '--data-binary', '--data-urlencode'].includes(token)) {
      const value = valueToken(index, token)
      if (value !== null) {
        dataParts.push(value)
        index += 1
      }
      continue
    }
    if (token === '-u' || token === '--user') {
      const value = valueToken(index, token)
      if (value !== null) {
        headers.push(`Authorization: Basic ${base64EncodeText(value)}`)
        index += 1
      }
      continue
    }
    if (token === '-b' || token === '--cookie') {
      const value = valueToken(index, token)
      if (value !== null) {
        headers.push(`Cookie: ${value}`)
        index += 1
      }
      continue
    }
    if (token === '-A' || token === '--user-agent') {
      const value = valueToken(index, token)
      if (value !== null) {
        headers.push(`User-Agent: ${value}`)
        index += 1
      }
      continue
    }
    if (token === '-m' || token === '--max-time' || token === '--connect-timeout') {
      const value = valueToken(index, token)
      if (value !== null) {
        const seconds = Math.round(Number(value))
        if (Number.isFinite(seconds) && seconds > 0) timeoutSeconds = Math.min(120, seconds)
        index += 1
      }
      continue
    }
    if (token === '-G' || token === '--get') {
      getMode = true
      continue
    }
    if (token === '-I' || token === '--head') {
      method = 'HEAD'
      continue
    }
    if (token === '-F' || token === '--form' || token === '--form-string') {
      warnings.push(token)
      valueToken(index, token)
      index += 1
      continue
    }
    if (['-o', '--output', '-c', '--cookie-jar', '--retry', '-e', '--referer', '-x', '--proxy'].includes(token)) {
      valueToken(index, token)
      index += 1
      continue
    }
    // 其余开关（--compressed、-k、-L、-s 等）不影响请求内容，直接忽略
  }

  if (!url) return { ok: false, error: '没有解析到有效的请求地址' }
  let finalUrl = url
  let body = ''
  if (getMode) {
    finalUrl = appendQuery(url, dataParts)
  } else {
    body = dataParts.join('&')
  }
  const finalMethod = method || (body ? 'POST' : 'GET')
  const draft = requestToDraft({
    method: finalMethod,
    url: finalUrl,
    headersText: headers.join('\n'),
    body: finalMethod === 'GET' || finalMethod === 'HEAD' ? '' : body,
    timeoutSeconds
  })
  if (!draft) return { ok: false, error: '没有解析到有效的请求地址' }
  return { ok: true, request: draft, warnings }
}
