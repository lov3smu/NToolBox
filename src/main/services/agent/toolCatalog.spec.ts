import { describe, it, expect } from 'vitest'
import {
  MAX_ACTIVE_EXTRA_TOOLS,
  buildToolCatalog,
  formatCatalogEntry,
  searchToolCatalog,
  selectToolDefinitions
} from './toolCatalog'
import { CORE_TOOL_NAMES } from '../../../shared/aiBehavior'

function tool(name, description = '', parameters = { type: 'object', properties: {} }) {
  return { type: 'function', function: { name, description, parameters } }
}

describe('buildToolCatalog', () => {
  it('dedupes definitions and extracts MCP server names', () => {
    const catalog = buildToolCatalog([
      tool('file-ops', '读写文件'),
      tool('file-ops', '重复定义'),
      tool('mcp__github__create_issue', '[MCP:github] create_issue：创建 issue'),
      { function: {} },
      null
    ])
    expect(catalog.map((entry) => entry.name)).toEqual(['file-ops', 'mcp__github__create_issue'])
    expect(catalog[0]).toMatchObject({ mcp: false, server: '' })
    expect(catalog[1]).toMatchObject({ mcp: true, server: 'github' })
  })

  it('returns an empty list for invalid input', () => {
    expect(buildToolCatalog(null)).toEqual([])
    expect(buildToolCatalog('file-ops')).toEqual([])
  })
})

describe('searchToolCatalog', () => {
  const catalog = buildToolCatalog([
    tool('file-ops', '读取、写入与编辑工作区文件'),
    tool('db-query', '执行 SQL 查询'),
    tool('mail-send', '发送电子邮件'),
    tool('mcp__github__create_issue', '[MCP:github] create_issue：创建 issue')
  ])

  it('ranks exact names above description matches', () => {
    const hits = searchToolCatalog(catalog, 'db-query')
    expect(hits[0].name).toBe('db-query')
  })

  it('matches CJK descriptions with the shared keyword matcher', () => {
    expect(searchToolCatalog(catalog, '文件').map((hit) => hit.name)).toContain('file-ops')
    expect(searchToolCatalog(catalog, '发邮件').map((hit) => hit.name)).toContain('mail-send')
    expect(searchToolCatalog(catalog, 'github').map((hit) => hit.name)).toContain('mcp__github__create_issue')
  })

  it('matches multi-token Chinese queries when only part of the tokens hit', () => {
    const hits = searchToolCatalog(catalog, '数据库 查询')
    expect(hits.map((hit) => hit.name)).toContain('db-query')
    const longHits = searchToolCatalog(catalog, '读取编辑')
    expect(longHits.map((hit) => hit.name)).toContain('file-ops')
  })

  it('honors exclude and limit and ignores empty queries', () => {
    expect(searchToolCatalog(catalog, '文件', { exclude: ['file-ops'] })).toEqual([])
    expect(searchToolCatalog(catalog, '无关词')).toEqual([])
    const limited = searchToolCatalog(catalog, 'i', { limit: 1 })
    expect(limited).toHaveLength(1)
    expect(searchToolCatalog(catalog, '   ')).toEqual([])
  })
})

describe('formatCatalogEntry', () => {
  it('renders name with a compact description snippet', () => {
    expect(formatCatalogEntry({ name: 'file-ops', description: '读取   文件' })).toBe('file-ops：读取 文件')
    expect(formatCatalogEntry({ name: 'memory' })).toBe('memory')
    expect(formatCatalogEntry({ name: '' })).toBe('')
  })
})

describe('selectToolDefinitions', () => {
  const definitions = [
    tool('file-ops'),
    tool('memory'),
    tool('db-query'),
    tool('z-tool'),
    tool('a-tool'),
    tool('mcp__github__create_issue')
  ]

  it('returns every definition unchanged in all mode', () => {
    expect(selectToolDefinitions(definitions, { mode: 'all' })).toBe(definitions)
  })

  it('keeps core tools in registry order and extras sorted by name', () => {
    const selected = selectToolDefinitions(definitions, { activeNames: ['z-tool', 'a-tool', 'memory'] })
    expect(selected.map((entry) => entry.function.name)).toEqual(['db-query', 'file-ops', 'memory', 'a-tool', 'z-tool'])
  })

  it('caps extra tools and drops unknown names', () => {
    const many = Array.from({ length: MAX_ACTIVE_EXTRA_TOOLS + 5 }, (_, index) => tool(`extra-${index}`))
    const selected = selectToolDefinitions([...definitions, ...many], {
      activeNames: [...many.map((entry) => entry.function.name), 'missing-tool']
    })
    expect(selected).toHaveLength(
      CORE_TOOL_NAMES.filter((name) => ['db-query', 'file-ops', 'memory'].includes(name)).length +
        MAX_ACTIVE_EXTRA_TOOLS
    )
    expect(selected.slice(3).map((entry) => entry.function.name)).toEqual(
      many
        .map((entry) => entry.function.name)
        .sort((a, b) => a.localeCompare(b))
        .slice(0, MAX_ACTIVE_EXTRA_TOOLS)
    )
  })

  it('keeps run-command resident in core mode', () => {
    const selected = selectToolDefinitions([tool('run-command'), tool('web-fetch')], {
      activeNames: ['web-fetch']
    })
    expect(selected.map((entry) => entry.function.name)).toEqual(['run-command', 'web-fetch'])
  })

  it('trims extras when the token budget is exceeded', () => {
    const heavy = (name) => tool(name, 'x'.repeat(4000))
    const selected = selectToolDefinitions([tool('memory'), heavy('aaa'), heavy('bbb')], {
      activeNames: ['aaa', 'bbb'],
      budgetTokens: 1200
    })
    expect(selected.map((entry) => entry.function.name)).toEqual(['memory', 'aaa'])
  })
})
