export const AI_ERROR_CATEGORIES = [
  'config',
  'auth',
  'quota',
  'rate_limit',
  'context_overflow',
  'invalid_request',
  'model_not_found',
  'network',
  'timeout',
  'server',
  'cancelled',
  'unknown'
]

export const AI_ERROR_HINTS = {
  config: '请先在设置 → 模型中完成服务商配置',
  auth: 'API 密钥无效或没有访问权限，请在设置 → 模型中检查密钥',
  quota: '账户余额或额度不足，请到服务商控制台充值或检查用量限制',
  rate_limit: '请求过于频繁，已触发服务商限流，请稍后重试',
  context_overflow: '上下文超出模型窗口，请压缩历史或新建会话后重试',
  invalid_request: '请求参数未被服务商接受，请检查模型名称与参数设置',
  model_not_found: '模型不存在或未开通，请检查模型名称是否可用',
  network: '网络连接失败，请检查网络或代理设置',
  timeout: '请求超时，请重试或检查网络状况',
  server: '服务商服务异常，请稍后重试',
  cancelled: '',
  unknown: ''
}

const TIMEOUT_CODES = new Set(['ETIMEDOUT', 'ESOCKETTIMEDOUT', 'ECONNABORTED'])
const NETWORK_CODES = new Set([
  'ENOTFOUND',
  'ECONNREFUSED',
  'ECONNRESET',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EPIPE',
  'ERR_INVALID_URL'
])

const MESSAGE_RULES: Array<[RegExp, string]> = [
  [/insufficient[_ ]?quota|insufficient_balance|quota|balance|arrears|billing|欠费|余额|额度/i, 'quota'],
  [/rate[_ ]?limit|too many requests|limit exceeded|限流|请求频繁/i, 'rate_limit'],
  [
    /context[_ ]?(length|window)|maximum context|too many tokens|token (limit|quota)|prompt is too long|reduce the length|上下文.{0,8}(超|限制)/i,
    'context_overflow'
  ],
  [/(api[_ -]?key|unauthorized|authentication|invalid token|permission denied|鉴权|密钥)/i, 'auth'],
  [
    /model.{0,24}(not found|not exist|does not exist|unsupported|not support)|模型.{0,8}(不存在|不支持)/i,
    'model_not_found'
  ],
  [/timeout|timed out|超时/i, 'timeout'],
  [/enotfound|econnrefused|econnreset|eai_again|fetch failed|network|网络|连接失败/i, 'network'],
  [/server error|internal error|bad gateway|service unavailable|overloaded|upstream/i, 'server']
]

export function classifyAiError(input: any = {}) {
  if (input?.cancelled) return 'cancelled'
  const status = Number(input?.status) || 0
  const code = String(input?.code || '').toUpperCase()
  const message = String(input?.message || '')

  if (status === 429) {
    return /insufficient|quota|balance|额度|余额/i.test(message) ? 'quota' : 'rate_limit'
  }
  if (status === 401 || status === 403) return 'auth'
  if (status === 402) return 'quota'
  if (status === 404) return 'model_not_found'
  if (status === 408) return 'timeout'
  if (status >= 500) return 'server'
  if (TIMEOUT_CODES.has(code)) return 'timeout'
  if (NETWORK_CODES.has(code)) return 'network'

  for (const [pattern, category] of MESSAGE_RULES) {
    if (pattern.test(message)) return category
  }
  if (status === 400 || status === 422) return 'invalid_request'
  return 'unknown'
}

export function aiErrorHint(category) {
  return AI_ERROR_HINTS[category] || ''
}

export function isRetryableAiError(category) {
  return category === 'rate_limit' || category === 'network' || category === 'timeout' || category === 'server'
}
