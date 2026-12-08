import { buildMcpToolName } from '../../../../shared/mcp'

export function normalizeTools(serverName, rawTools) {
  const tools: any[] = []
  const seen = new Set<any>()
  for (const raw of rawTools) {
    const toolName = typeof raw?.name === 'string' ? raw.name.trim() : ''
    if (!toolName) continue

    const fullName = buildMcpToolName(serverName, toolName)
    if (seen.has(fullName)) continue
    seen.add(fullName)

    const schema =
      raw.inputSchema && typeof raw.inputSchema === 'object' && !Array.isArray(raw.inputSchema)
        ? raw.inputSchema
        : { type: 'object', properties: {} }

    tools.push({
      fullName,
      serverName,
      toolName,
      description: typeof raw.description === 'string' ? raw.description.trim() : '',
      parameters: schema,
      readOnly: raw.annotations?.readOnlyHint === true
    })
  }
  return tools
}

export function buildToolDefinitions(tools) {
  return tools.map((tool) => {
    const suffix = tool.description ? `：${tool.description}` : ''
    return {
      type: 'function',
      function: {
        name: tool.fullName,
        description: `[MCP:${tool.serverName}] ${tool.toolName}${suffix}`.slice(0, 1024),
        parameters: tool.parameters
      }
    }
  })
}

export function buildToolSkill(tool) {
  return {
    name: tool.fullName,
    description: `[MCP:${tool.serverName}] ${tool.description || tool.toolName}`,
    parameters: tool.parameters,
    type: 'mcp',
    mcp: { server: tool.serverName, tool: tool.toolName }
  }
}
