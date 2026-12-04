import { t } from '../../i18n.js'
import { getConfig } from '../../config.js'
import { normalizeMcpServers } from '../../../../shared/mcp.js'
import { pickMailDraftTool, pickMailSendTool } from '../../../../shared/emailTemplates.js'
import { McpClient } from './client.js'
import { trimError } from './errors.js'
import { manager } from './manager.js'
import { clearMcpAuditLog as clearAuditLog, getMcpAuditLog as getAuditLog } from './audit.js'

export async function initMcp(servers) {
  const source = servers === undefined ? getConfig().extensions?.mcp_servers : servers
  return await manager.reload(source)
}

export async function reloadMcpFromConfig() {
  return await initMcp()
}

export async function testMcpServer(rawServer) {
  const [server] = normalizeMcpServers([{ ...rawServer, enabled: true }])
  if (!server) {
    return {
      success: false,
      error: t('MCP 配置无效：服务名仅允许小写字母、数字和连字符；stdio 需要启动命令，HTTP/SSE 需要 http(s) 地址')
    }
  }

  const client = new McpClient(server)
  try {
    const tools = await client.start()
    return {
      success: true,
      toolCount: tools.length,
      tools: tools.map((tool) => tool.name).slice(0, 20)
    }
  } catch (error) {
    return { success: false, error: trimError(error) }
  } finally {
    client.stop()
  }
}

export function stopMcp() {
  manager.stopAll()
}

export function getMcpStatus() {
  return manager.getStatus()
}

export function getMcpToolDefinitions() {
  return manager.getToolDefinitions()
}

export function getMcpSkill(name) {
  return manager.getSkill(name)
}

export async function callMcpTool(name, args) {
  return await manager.callTool(name, args)
}

// 供邮件模板发送使用：只在已连接、已启用的 MCP 工具里挑选
export function findMailSendTool() {
  return pickMailSendTool(Array.from(manager.toolIndex.values()))
}

// 供邮件模板存草稿使用：仅挑选具备草稿写入语义的 MCP 工具
export function findMailDraftTool() {
  return pickMailDraftTool(Array.from(manager.toolIndex.values()))
}

export function getMcpAuditLog(options) {
  return getAuditLog(options)
}

export function clearMcpAuditLog() {
  return clearAuditLog()
}

export { McpClient }
export { resolveMcpEndpointUrl } from './protocol.js'
export { isMcpToolName } from '../../../../shared/mcp.js'
