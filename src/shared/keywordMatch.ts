const KEYWORD_TOKEN_PATTERN = /[\u4e00-\u9fff]+|[a-z0-9_./-]+/g
const CJK_TOKEN_PATTERN = /^[\u4e00-\u9fff]+$/

// 关键词按中文连续串与英文/数字片段切分（分词），供模板搜索复用
export function tokenizeKeyword(keyword) {
  const text = typeof keyword === 'string' ? keyword.trim().toLowerCase() : ''
  return text ? text.match(KEYWORD_TOKEN_PATTERN) || [] : []
}

function matchCjkRun(run, haystack) {
  if (run.length <= 2) return haystack.includes(run)
  let hits = 0
  const total = run.length - 1
  for (let index = 0; index < total; index += 1) {
    if (haystack.includes(run.slice(index, index + 2))) hits += 1
  }
  return hits >= Math.ceil(total / 2)
}

// 子串未命中时按中文二元片段回退，让“短消息”也能匹配“短信消息模板”这类词序差异
export function matchKeyword(fields, keyword) {
  const needle = typeof keyword === 'string' ? keyword.trim().toLowerCase() : ''
  if (!needle) return true
  const haystack = (Array.isArray(fields) ? fields : [fields])
    .filter((part) => typeof part === 'string' && part)
    .join('\n')
    .toLowerCase()
  if (!haystack) return false
  if (haystack.includes(needle)) return true
  const tokens = tokenizeKeyword(needle)
  if (!tokens.length) return false
  return tokens.every((token) =>
    CJK_TOKEN_PATTERN.test(token) ? matchCjkRun(token, haystack) : haystack.includes(token)
  )
}
