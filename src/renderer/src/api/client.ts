export type HttpQuery = Record<string, string | number | boolean | null | undefined>

export interface HttpRequestOptions extends Omit<RequestInit, 'body'> {
  body?: BodyInit | Record<string, unknown> | null
  query?: HttpQuery
  timeoutMs?: number
}

export class HttpError extends Error {
  status: number
  statusText: string
  body: unknown

  constructor(message: string, response: Response, body: unknown) {
    super(message)
    this.name = 'HttpError'
    this.status = response.status
    this.statusText = response.statusText
    this.body = body
  }
}

const DEFAULT_TIMEOUT = 30000

function buildUrl(url: string, query?: HttpQuery) {
  const base = import.meta.env.VITE_API_BASE_URL || ''
  const target = /^https?:\/\//.test(url) ? url : `${base.replace(/\/$/, '')}/${url.replace(/^\//, '')}`
  if (!query) return target
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null) search.set(key, String(value))
  }
  const text = search.toString()
  return text ? `${target}${target.includes('?') ? '&' : '?'}${text}` : target
}

function isJsonBody(body: HttpRequestOptions['body']): body is Record<string, unknown> {
  return (
    Boolean(body) &&
    typeof body === 'object' &&
    !(body instanceof FormData) &&
    !(body instanceof Blob) &&
    !(body instanceof ArrayBuffer)
  )
}

async function parseBody(response: Response) {
  if (response.status === 204) return null
  const type = response.headers.get('content-type') || ''
  if (type.includes('application/json')) return response.json()
  return response.text()
}

export async function request<T = unknown>(url: string, options: HttpRequestOptions = {}): Promise<T> {
  const { body, query, timeoutMs = DEFAULT_TIMEOUT, headers, ...init } = options
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const finalHeaders = new Headers(headers)
  let finalBody: BodyInit | undefined

  if (body !== undefined && body !== null) {
    if (isJsonBody(body)) {
      finalBody = JSON.stringify(body)
      if (!finalHeaders.has('content-type')) finalHeaders.set('content-type', 'application/json')
    } else {
      finalBody = body as BodyInit
    }
  }

  try {
    const response = await fetch(buildUrl(url, query), {
      ...init,
      headers: finalHeaders,
      body: finalBody,
      signal: controller.signal
    })
    const parsed = await parseBody(response)
    if (!response.ok) {
      throw new HttpError(`HTTP ${response.status} ${response.statusText}`, response, parsed)
    }
    return parsed as T
  } finally {
    clearTimeout(timer)
  }
}

export const http = {
  request,
  get: <T = unknown>(url: string, options: Omit<HttpRequestOptions, 'method'> = {}) =>
    request<T>(url, { ...options, method: 'GET' }),
  post: <T = unknown>(url: string, body?: HttpRequestOptions['body'], options: Omit<HttpRequestOptions, 'body'> = {}) =>
    request<T>(url, { ...options, method: 'POST', body }),
  put: <T = unknown>(url: string, body?: HttpRequestOptions['body'], options: Omit<HttpRequestOptions, 'body'> = {}) =>
    request<T>(url, { ...options, method: 'PUT', body }),
  patch: <T = unknown>(
    url: string,
    body?: HttpRequestOptions['body'],
    options: Omit<HttpRequestOptions, 'body'> = {}
  ) => request<T>(url, { ...options, method: 'PATCH', body }),
  delete: <T = unknown>(url: string, options: Omit<HttpRequestOptions, 'method'> = {}) =>
    request<T>(url, { ...options, method: 'DELETE' })
}
