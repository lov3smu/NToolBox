import { buildToolCatalog, formatCatalogEntry, searchToolCatalog } from '../../../services/agent/toolCatalog.js'

const MAX_RESULTS = 12

export default async function handler(params, context) {
  const query = typeof params?.query === 'string' ? params.query.trim() : ''
  if (!query) return { success: false, error: 'query 不能为空，请描述需要检索的能力' }

  if (context?.toolLoadingMode === 'all') {
    return { success: true, content: '当前为「全部加载」模式，所有工具均已可用，无需检索。', metadata: { mode: 'all' } }
  }

  const definitions = typeof context?.listToolDefinitions === 'function' ? context.listToolDefinitions() : []
  const catalog = buildToolCatalog(definitions)
  const activeNames = Array.isArray(context?.getActiveTools?.()) ? context.getActiveTools() : []
  const active = new Set(activeNames)
  const rawLimit = Number(params?.max_results)
  const limit = Number.isFinite(rawLimit) ? Math.min(MAX_RESULTS, Math.max(1, Math.round(rawLimit))) : 8

  const matches = searchToolCatalog(catalog, query, { limit })
  if (!matches.length) {
    return {
      success: true,
      content: `没有找到与「${query}」匹配的工具。可以换一个更具体的关键词，或直接说明想完成的任务。`,
      metadata: { query, matched: [], activated: [] }
    }
  }

  const activated =
    typeof context?.activateTools === 'function' ? context.activateTools(matches.map((entry) => entry.name)) : []
  const lines = matches.map((entry, index) => {
    const suffix = active.has(entry.name) ? '（已加载）' : ''
    return `${index + 1}. ${formatCatalogEntry(entry)}${suffix}`
  })
  const summary = activated.length
    ? `已加载 ${activated.length} 个工具，下一轮可直接调用：`
    : '这些工具已在当前上下文中，可直接调用：'

  return {
    success: true,
    content: `${summary}\n${lines.join('\n')}`,
    metadata: { query, matched: matches.map((entry) => entry.name), activated }
  }
}
