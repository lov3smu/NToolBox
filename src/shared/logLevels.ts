export const LOG_LEVEL_VALUES = Object.freeze(['error', 'warn', 'info', 'debug'])

export const LOG_LEVEL_DEFAULT = 'info'

export const LOG_LEVEL_OPTIONS = Object.freeze([
  { value: 'error', label: '仅错误', hint: '只记录错误，日志文件最小', icon: 'alert-circle', tone: 'danger' },
  { value: 'warn', label: '警告及以上', hint: '记录警告与错误', icon: 'alert-triangle', tone: 'warning' },
  { value: 'info', label: '常规（默认）', hint: '记录关键操作与请求概况', icon: 'info' },
  { value: 'debug', label: '调试', hint: '记录完整请求细节，仅排查问题时使用', icon: 'code' }
])

export function normalizeLogLevel(value = undefined) {
  return LOG_LEVEL_VALUES.includes(value) ? value : LOG_LEVEL_DEFAULT
}
