import { describe, expect, it } from 'vitest'
import handler from './handler'
import { extractLocalToolCallsFromContent } from '../../../services/ai/providers/localToolAdapter'
import { createToolContext, resolveIterationTools, toolRuntimeOptions } from '../../../services/agent/chatTools'

function tool(name, description, properties = {}) {
  return {
    type: 'function',
    function: { name, description, parameters: { type: 'object', properties } }
  }
}

const definitions = [
  tool('tool-search', '检索并加载工具', { query: { type: 'string' } }),
  tool('file-ops', '安全读写本地文件：列出、读取、精确替换、写入、搜索', { action: { type: 'string' } }),
  tool('web-fetch', '抓取网页内容', { url: { type: 'string' } })
]

describe('tool-search skill', () => {
  it('parses the reported DSML call and activates matching tools through the real handler', async () => {
    const bar = '\uFF5C'
    const raw = `<${bar}DSML${bar} calls>
<${bar}DSML${bar} invoke name="tool-search">
<${bar}DSML${bar} parameter name="query" string="true">file ops read write edit search 文件读写</${bar}DSML${bar} parameter>
</${bar}DSML${bar} invoke>
</${bar}DSML${bar} calls>`
    const parsed = extractLocalToolCallsFromContent(raw)
    expect(parsed.toolCalls[0].function.name).toBe('tool-search')
    const args = JSON.parse(parsed.toolCalls[0].function.arguments)

    const context = createToolContext(definitions, { mode: 'core' })
    const result: any = await handler(args, toolRuntimeOptions(context))
    expect(result.success).toBe(true)
    expect(result.metadata.matched).toContain('file-ops')
    expect(result.metadata.activated).toContain('file-ops')
    expect(result.content).toContain('file-ops')
    expect(context.activeToolNames).toContain('file-ops')
  })

  it('activates non-core tools returned by search and handles empty/all-mode queries', async () => {
    const context = createToolContext(definitions, { mode: 'core' })
    const result: any = await handler({ query: '抓取网页' }, toolRuntimeOptions(context))
    expect(result.metadata.activated).toContain('web-fetch')
    expect(context.activeToolNames).toContain('web-fetch')
    expect(resolveIterationTools(context).map((entry) => entry.function.name)).toContain('web-fetch')

    expect((await handler({ query: '   ' }, {})).success).toBe(false)
    const allMode: any = await handler({ query: '文件' }, { toolLoadingMode: 'all' })
    expect(allMode).toMatchObject({ success: true, metadata: { mode: 'all' } })
  })
})
