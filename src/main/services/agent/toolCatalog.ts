import { CORE_TOOL_NAMES } from '../../../shared/aiBehavior'
import { matchKeyword, tokenizeKeyword } from '../../../shared/keywordMatch'
import { isMcpToolName, parseMcpToolName } from '../../../shared/mcp'
import { estimateToolsTokens } from '../ai/tokens'

export const MAX_ACTIVE_EXTRA_TOOLS = 12
export const TOOLS_TOKEN_BUDGET_RATIO = 0.2
export const DEFAULT_SEARCH_LIMIT = 8

const SNIPPET_CHARS = 80

function normalizeDefinition(tool) {
  const fn = tool?.function && typeof tool.function === 'object' ? tool.function : tool
  const name = typeof fn?.name === 'string' ? fn.name.trim() : ''
  if (!name) return null
  const description = typeof fn?.description === 'string' ? fn.description.trim() : ''
  const mcp = isMcpToolName(name) ? parseMcpToolName(name) : null
  return { name, description, mcp: Boolean(mcp), server: mcp?.server || '' }
}

// 工具目录：只保留检索与摘录需要的字段，避免把完整 schema 反复携带
export function buildToolCatalog(definitions) {
  if (!Array.isArray(definitions)) return []
  const seen = new Set<any>()
  const catalog: any[] = []
  for (const tool of definitions) {
    const entry = normalizeDefinition(tool)
    if (!entry || seen.has(entry.name)) continue
    seen.add(entry.name)
    catalog.push(entry)
  }
  return catalog
}

const CJK_PATTERN = /^[\u4e00-\u9fff]+$/

// 多词/长中文查询允许部分命中：整词命中权重更高，中文长串按二元片段计分
function partialTokenScore(entry, needle) {
  const haystack = [entry.name, entry.server, entry.description].join('\n').toLowerCase()
  const tokens = tokenizeKeyword(needle)
  if (!tokens.length) return 0
  let matched = 0
  let partial = 0
  for (const token of tokens) {
    if (haystack.includes(token)) {
      matched += 2
      continue
    }
    if (!CJK_PATTERN.test(token) || token.length <= 2) continue
    let hits = 0
    for (let index = 0; index < token.length - 1; index += 1) {
      if (haystack.includes(token.slice(index, index + 2))) hits += 1
    }
    if (hits > 0) partial += Math.min(2, hits)
  }
  if (!matched && !partial) return 0
  if (matched >= tokens.length * 2) return 6
  return Math.min(4, matched + partial)
}

function scoreEntry(entry, needle) {
  const name = entry.name.toLowerCase()
  let score = 0
  if (name === needle) score += 100
  else if (name.includes(needle)) score += 30
  if (entry.server && entry.server.includes(needle)) score += 20
  if (entry.description.toLowerCase().includes(needle)) score += 10
  if (!score) {
    score += matchKeyword([entry.name, entry.description], needle) ? 5 : partialTokenScore(entry, needle)
  }
  return score
}

export function searchToolCatalog(catalog, query, options: any = {}) {
  const needle = typeof query === 'string' ? query.trim().toLowerCase() : ''
  if (!needle) return []
  const excluded = new Set(Array.isArray(options.exclude) ? options.exclude : [])
  const matched: any[] = []
  for (const entry of Array.isArray(catalog) ? catalog : []) {
    if (!entry || excluded.has(entry.name)) continue
    const score = scoreEntry(entry, needle)
    if (score > 0) matched.push({ ...entry, score })
  }
  matched.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.name.localeCompare(b.name)))
  const limit = Number.isFinite(options.limit) && options.limit > 0 ? Math.floor(options.limit) : DEFAULT_SEARCH_LIMIT
  return matched.slice(0, limit)
}

export function formatCatalogEntry(entry) {
  const name = typeof entry?.name === 'string' ? entry.name : ''
  if (!name) return ''
  const description = typeof entry.description === 'string' ? entry.description.replace(/\s+/g, ' ').trim() : ''
  return description ? `${name}：${description.slice(0, SNIPPET_CHARS)}` : name
}

function definitionName(tool) {
  return tool?.function?.name || tool?.name || ''
}

// 当前轮要发送的工具：核心工具按固定顺序常驻，激活工具按名称排序保证缓存稳定
export function selectToolDefinitions(definitions, options: any = {}) {
  const list = Array.isArray(definitions) ? definitions : []
  if (options.mode === 'all') return list
  const byName = new Map<any, any>()
  for (const tool of list) {
    const name = definitionName(tool)
    if (typeof name === 'string' && name && !byName.has(name)) byName.set(name, tool)
  }
  const coreNames = Array.isArray(options.coreNames) ? options.coreNames : CORE_TOOL_NAMES
  const core: any[] = []
  const coreSet = new Set<any>()
  for (const name of coreNames) {
    const tool = byName.get(name)
    if (!tool || coreSet.has(name)) continue
    coreSet.add(name)
    core.push(tool)
  }
  const maxExtra = Number.isFinite(options.maxExtra)
    ? Math.max(0, Math.floor(options.maxExtra))
    : MAX_ACTIVE_EXTRA_TOOLS
  const activeNames = Array.isArray(options.activeNames) ? options.activeNames : []
  const extras = Array.from(new Set(activeNames))
    .filter((name) => typeof name === 'string' && name && !coreSet.has(name) && byName.has(name))
    .sort((a: string, b: string) => a.localeCompare(b))
    .slice(0, maxExtra)
    .map((name) => byName.get(name))
  let selected = [...core, ...extras]
  const budget = Number.isFinite(options.budgetTokens) ? options.budgetTokens : 0
  if (budget > 0) {
    while (selected.length > core.length && estimateToolsTokens(selected) > budget) {
      selected = [...core, ...selected.slice(core.length, -1)]
    }
  }
  return selected
}
