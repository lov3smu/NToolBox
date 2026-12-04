import { t } from '../../i18n.js'
import { CJK_STOP_TOKENS, MAX_CONTENT_LENGTH, SENSITIVE_PATTERNS } from './constants.js'

function detectSensitive(content) {
  return SENSITIVE_PATTERNS.some((pattern) => pattern.test(content))
}

export function validateContent(raw) {
  const content = typeof raw === 'string' ? raw.trim() : ''
  if (!content) return { error: t('记忆内容不能为空') }
  if (content.length > MAX_CONTENT_LENGTH) {
    return { error: `记忆内容不能超过 ${MAX_CONTENT_LENGTH} 字` }
  }
  if (detectSensitive(content)) {
    return { error: t('记忆内容疑似包含密码、密钥或令牌，请勿保存敏感信息') }
  }
  return { content }
}

export function contentSimilarity(left, right) {
  const a = new Set(tokenize(String(left || '')))
  const b = new Set(tokenize(String(right || '')))
  if (a.size === 0 || b.size === 0) return 0
  let shared = 0
  for (const token of a) {
    if (b.has(token)) shared += 1
  }
  return shared / (a.size + b.size - shared)
}

export function tokenize(query) {
  const parts = query.toLowerCase().match(/[a-z0-9_]+|[\u3400-\u4dbf\u4e00-\u9fff]+/g) || []
  const tokens = new Set()
  for (const part of parts) {
    if (/[\u3400-\u4dbf\u4e00-\u9fff]/.test(part)) {
      if (part.length === 1) continue
      for (let index = 0; index < part.length - 1; index += 1) {
        const token = part.slice(index, index + 2)
        if (!CJK_STOP_TOKENS.has(token)) tokens.add(token)
      }
      if (part.length >= 3) tokens.add(part)
    } else if (part.length >= 2) {
      tokens.add(part)
    }
  }
  return [...tokens]
}

export function countOccurrences(text, token, limit = 20) {
  if (!token) return 0
  let count = 0
  let index = 0
  while (count < limit) {
    index = text.indexOf(token, index)
    if (index < 0) break
    count += 1
    index += token.length
  }
  return count
}
