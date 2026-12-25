import { isMcpToolName } from '../../../../shared/mcp'

// MCP 工具执行授权信号：只有主进程 Agent 审批流程批准后，才把本次调用的 runtime 对象登记为已批准。
// 使用 WeakMap 而不是 runtime 上的布尔字段，避免渲染层请求参数或技能上下文伪造审批信号。
const approvedCalls = new WeakMap<object, Set<string>>()

function isObjectKey(value: any): value is object {
  return (typeof value === 'object' && value !== null) || typeof value === 'function'
}

export function grantMcpToolExecution(runtime: any, name: any) {
  if (!isObjectKey(runtime) || !isMcpToolName(name)) return
  let names = approvedCalls.get(runtime)
  if (!names) {
    names = new Set<string>()
    approvedCalls.set(runtime, names)
  }
  names.add(name)
}

export function isMcpToolExecutionGranted(runtime: any, name: any) {
  if (!isObjectKey(runtime) || !isMcpToolName(name)) return false
  return approvedCalls.get(runtime)?.has(name) === true
}
