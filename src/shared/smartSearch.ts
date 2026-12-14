const FILLER_PATTERN = /(帮我|麻烦|请|我想|我要|想要|怎么|如何|怎样|能不能|可以|一下|吧|呢|吗)/g
const LEADING_NAV_VERB =
  /^(打开|进入|跳转到|跳转|前往|去|启动|使用|用|切换到|切换|切到|换到|设置|开启|关闭|运行|执行|查看|寻找|搜索|查找|定位)\s*/
const LEADING_WORK_VERB = /^(生成|计算|解析|解码|编码|转换|制作|创建|新建)\s+/
const PUNCTUATION = /[，。？！、,.!?;；:：'"“”‘’()（）[\]【】<>《》]/g

export const ACTION_RISK_LABELS = Object.freeze({
  read: '只读',
  write: '写入',
  destructive: '破坏性'
})

export interface SmartSearchAction {
  id: string
  title?: string
  subtitle?: string
  keywords?: string
  categoryLabel?: string
  group?: string
  risk?: string
  boost?: number
  fallback?: boolean
  [key: string]: unknown
}

export function normalizeSmartQuery(raw: string): string {
  const trimmed = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(PUNCTUATION, ' ')
  if (!trimmed) return ''
  let normalized = trimmed
  for (let i = 0; i < 3; i++) {
    const next = normalized
      .replace(FILLER_PATTERN, ' ')
      .replace(LEADING_NAV_VERB, '')
      .replace(LEADING_WORK_VERB, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (next === normalized) break
    normalized = next
  }
  return normalized
}

export function extractSmartTerms(raw: string): Map<string, number> {
  const terms = new Map<string, number>()
  const add = (term: string, weight: number) => {
    const value = term.trim().toLowerCase()
    if (!value) return
    if ((terms.get(value) || 0) < weight) terms.set(value, weight)
  }
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(PUNCTUATION, ' ')
    .replace(/\s+/g, ' ')
  const normalized = normalizeSmartQuery(raw)
  if (!normalized) return terms
  add(cleaned, 7)
  add(normalized, 10)
  const tokens = normalized.split(/\s+/).filter(Boolean)
  for (const token of tokens) {
    add(token, 6)
    if (/^[a-z0-9][a-z0-9_+.-]*$/.test(token)) add(token, 4)
  }
  for (const token of tokens) {
    for (const run of token.match(/[\u4e00-\u9fff]+/g) || []) {
      for (let i = 0; i < run.length - 1; i++) {
        add(run.slice(i, i + 2), 2)
      }
    }
  }
  return terms
}

function actionHaystack(action: SmartSearchAction, translate: (_value: string) => string): string {
  return [
    action.title,
    action.subtitle,
    action.keywords,
    action.categoryLabel,
    action.title ? translate(action.title) : '',
    action.subtitle ? translate(action.subtitle) : '',
    action.categoryLabel ? translate(action.categoryLabel) : ''
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

export function rankSmartActions<T extends SmartSearchAction>(
  query: string,
  actions: T[],
  translate: (_value: string) => string = (value) => value,
  limit = 3
): T[] {
  const raw = String(query || '').trim()
  const normalized = normalizeSmartQuery(raw)
  if (normalized.length < 2 || !Array.isArray(actions) || !actions.length) return []
  const rawLower = raw.toLowerCase()
  const terms = extractSmartTerms(raw)
  const scored: Array<{ action: T; score: number; index: number }> = []
  actions.forEach((action, index) => {
    if (!action || (action.group === 'recent' && action.recordId)) return
    const title = String(action.title || '').toLowerCase()
    const translatedTitle = String(action.title ? translate(action.title) : '').toLowerCase()
    const haystack = actionHaystack(action, translate)
    let score = 0
    for (const [term, weight] of terms) {
      if (title === term || translatedTitle === term) score += weight * 3
      else if (title.includes(term) || translatedTitle.includes(term)) score += weight * 2
      else if (haystack.includes(term)) score += weight
    }
    for (const text of [title, translatedTitle]) {
      if (text.length >= 2 && (rawLower.includes(text) || normalized.includes(text))) score += 6
    }
    if (score < 4) return
    score += Math.max(0, Number(action.boost) || 0)
    if (action.fallback === true) score = Math.min(score, 1)
    scored.push({ action, score, index })
  })
  scored.sort((a, b) => b.score - a.score || a.index - b.index)
  return scored.slice(0, Math.max(0, limit)).map((entry) => entry.action)
}
