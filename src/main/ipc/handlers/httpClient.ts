import { IPC_CHANNELS } from '../../../shared/ipc'
import { sendHttpRequest } from '../../services/network'
import { resolveRequestSecrets } from '../../services/profiles'
import { recordActivityEvent } from '../../services/activity'
import { log } from '../../utils/index'
import {
  loadHttpClientState,
  loadHttpHistory,
  saveHttpClientState,
  saveHttpHistory
} from '../../services/sqlite/httpClientRepository'

function requestLabel(request) {
  const method = String(request?.method || 'GET').toUpperCase()
  const url = String(request?.url || '')
  return `${method} ${url}`.trim()
}

function recordRequest(request, result) {
  const failed = !result || result.success === false
  recordActivityEvent({
    kind: 'http',
    title: requestLabel(request),
    body: failed ? String(result?.error || '') : `${result.status} ${result.statusText || ''}`.trim(),
    route: '/http-client',
    status: failed ? 'failed' : 'success',
    duration: Number(result?.elapsedMs) || 0
  })
}

function displayRequest(request) {
  const displayUrl = typeof request?.displayUrl === 'string' ? request.displayUrl.trim() : ''
  return displayUrl ? { ...request, url: displayUrl } : request
}

export function registerHttpClientHandlers(handle) {
  handle(IPC_CHANNELS.httpStateLoad, async () => {
    try {
      const [state, history] = await Promise.all([loadHttpClientState(), loadHttpHistory()])
      return { success: true, state, history }
    } catch (error) {
      log.warn('读取 HTTP 工作区失败:', error.message)
      return { success: false, state: null, history: [] }
    }
  })

  handle(IPC_CHANNELS.httpStateSave, async (_event, state) => {
    try {
      return await saveHttpClientState(state)
    } catch (error) {
      log.warn('保存 HTTP 工作区失败:', error.message)
      return false
    }
  })

  handle(IPC_CHANNELS.httpHistorySave, async (_event, history) => {
    try {
      return await saveHttpHistory(history)
    } catch (error) {
      log.warn('保存 HTTP 请求历史失败:', error.message)
      return false
    }
  })

  handle(IPC_CHANNELS.httpRequest, async (_event, request) => {
    const activityRequest = displayRequest(request)
    const resolved = await resolveRequestSecrets(request)
    if (!resolved.ok) {
      recordRequest(activityRequest, { success: false, error: resolved.error })
      return { success: false, status: 0, elapsedMs: 0, error: resolved.error }
    }
    const result = await sendHttpRequest(resolved.request)
    recordRequest(activityRequest, result)
    return result
  })
}
