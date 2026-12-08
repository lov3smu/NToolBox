// HTTP 工作台的浏览器辅助（草稿、旧数据迁移、下载）；不依赖 Vue。

import { HTTP_HISTORY_KEY, HTTP_HISTORY_LIMIT } from '@shared/httpClient'
import { normalizeHttpClientState } from '@shared/httpCollections'

export const HISTORY_KEY = HTTP_HISTORY_KEY
export const HISTORY_LIMIT = HTTP_HISTORY_LIMIT
export const STATE_KEY = 'ntb_http_client_state'
export const DRAFT_KEY = 'ntb_http_draft'
export const VARIABLE_SAMPLE = '{{变量名}}'
export const DEFAULT_HEADERS = 'Accept: */*\nContent-Type: application/json'
export const DEFAULT_TIMEOUT_SECONDS = 30

export function clampTimeout(value) {
  const num = Number(value)
  if (!Number.isFinite(num) || num <= 0) return DEFAULT_TIMEOUT_SECONDS
  return Math.min(120, Math.max(1, Math.round(num)))
}

export function loadDraft() {
  try {
    const parsed = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null')
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

export function persistDraft(snapshot) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(snapshot))
  } catch {
    // 存储不可用时仅保留内存中的草稿
  }
}

export function loadLegacyClientState() {
  try {
    return normalizeHttpClientState(JSON.parse(localStorage.getItem(STATE_KEY) || 'null'))
  } catch {
    return normalizeHttpClientState(null)
  }
}

export function removeLegacyKeys() {
  try {
    localStorage.removeItem(STATE_KEY)
    localStorage.removeItem(HISTORY_KEY)
  } catch {
    // 旧存储不可用时忽略
  }
}

export function hasHttpState(state) {
  return Boolean(state?.collections?.length || state?.environments?.length)
}

export function loadLegacyHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]')
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((entry) => entry && typeof entry.url === 'string' && typeof entry.method === 'string')
      .slice(0, HISTORY_LIMIT)
  } catch {
    return []
  }
}

export function downloadJson(payload, fileName) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const objectUrl = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  setTimeout(() => URL.revokeObjectURL(objectUrl), 0)
}

// Vue 的深层响应式对象是 Proxy，不能直接跨 IPC 结构化克隆。
export function toIpcPayload(value) {
  return JSON.parse(JSON.stringify(value))
}
