// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { t } from '../../i18n'

export function trimError(error) {
  const text = String(error?.message || error || t('未知错误'))
    .replace(/\s+/g, ' ')
    .trim()
  return text.slice(0, 300)
}

export function timeoutError(method, timeout) {
  return new Error(t('MCP 请求超时（{p0}，{p1} 秒）', { p0: method, p1: Math.round(timeout / 1000) }))
}

export function missingResponseError(method) {
  return new Error(t('MCP 服务未返回请求 {p0} 的响应', { p0: method }))
}

export function httpStatusError(status, statusText, detail) {
  const text = String(detail || statusText || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300)
  const error = new Error(
    t('MCP 服务返回 HTTP {p0}：{p1}', {
      p0: status,
      p1: text || '-'
    })
  )
  error.isHttpStatus = true
  return error
}
