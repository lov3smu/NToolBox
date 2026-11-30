import { IPC_CHANNELS } from '../../../shared/ipc.js'
import { sendHttpRequest } from '../../services/httpClient.js'
import { resolveRequestSecrets } from '../../services/profiles.js'
import { recordActivityEvent } from '../../services/activityEvents.js'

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

export function registerHttpClientHandlers(handle) {
  handle(IPC_CHANNELS.httpRequest, async (_event, request) => {
    const resolved = await resolveRequestSecrets(request)
    if (!resolved.ok) {
      recordRequest(request, { success: false, error: resolved.error })
      return { success: false, status: 0, elapsedMs: 0, error: resolved.error }
    }
    const result = await sendHttpRequest(resolved.request)
    recordRequest(resolved.request, result)
    return result
  })
}
