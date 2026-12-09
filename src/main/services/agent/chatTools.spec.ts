import { describe, expect, it } from 'vitest'
import {
  DEFERRED_TOOLS_HINT,
  createToolContext,
  executeToolCall,
  toolRuntimeOptions,
  toolsHintForContext
} from './chatTools'

const definitions = [
  {
    type: 'function',
    function: {
      name: 'mcp__mail__send_email',
      description: 'Send email',
      parameters: { type: 'object', properties: {} }
    }
  }
]

describe('tool context MCP hint', () => {
  it('tells the model which MCP connectors are available in core mode', () => {
    const context = createToolContext(definitions, { mode: 'core' })
    const hint = toolsHintForContext(context)
    expect(hint).toContain(DEFERRED_TOOLS_HINT)
    expect(hint).toContain('mail（1 个工具）')
    expect(hint).toContain('tool-search')
  })

  it('exposes the current definitions to subagent runtime', () => {
    const context = createToolContext(definitions, { mode: 'all' })
    expect(toolRuntimeOptions(context).listToolDefinitions()).toHaveLength(1)
  })

  it('blocks tools outside the allowed subagent set before execution', async () => {
    const result = await executeToolCall('file-ops', {}, { allowedTools: new Set(['db-query']) })
    expect(result.success).toBe(false)
    expect(result.error).toContain('不在当前允许范围')
  })

  it('does not add the deferred hint in all mode', () => {
    const context = createToolContext(definitions, { mode: 'all' })
    expect(toolsHintForContext(context)).toBe('')
  })
})
