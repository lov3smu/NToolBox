import fs from 'node:fs'
import path from 'node:path'
import {
  normalizeAiAgentMaxIterations,
  normalizeAiAgentTimeoutMin,
  normalizeToolAllowlist,
  normalizeToolPolicy
} from '../../../shared/aiBehavior'
import { t } from '../i18n'

const POLICY_STRENGTH = { auto: 0, 'high-risk': 1, all: 2 }

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function cleanText(value, maxLength) {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, maxLength)
}

function sanitizeTaskContext(raw) {
  if (!isPlainObject(raw)) return null
  const goal = cleanText(raw.goal, 2000)
  const status = cleanText(raw.status, 200)
  const history = Array.isArray(raw.history)
    ? raw.history
        .filter((item) => isPlainObject(item))
        .slice(-20)
        .map((item) => ({
          goal: cleanText(item.goal, 500),
          status: cleanText(item.status, 50),
          updatedAt: Number.isFinite(Number(item.updatedAt)) ? Number(item.updatedAt) : 0
        }))
    : []
  if (!goal && !status && history.length === 0) return null
  return { goal, status, history }
}

function resolveApprovalPolicy(raw, config) {
  const configured = normalizeToolPolicy(config?.ai?.agent?.tool_policy)
  const requested = raw.approvalPolicy === undefined ? configured : normalizeToolPolicy(raw.approvalPolicy, configured)
  // 渲染层不能通过请求参数把已配置的审批策略放宽
  return POLICY_STRENGTH[requested] >= POLICY_STRENGTH[configured] ? requested : configured
}

// IPC 边界统一收口：只接受白名单字段，并按配置上限收敛轮次、超时、审批与工作区
export function sanitizeChatOptions(raw: any, config: any = {}) {
  if (raw === undefined || raw === null) return { options: {} }
  if (!isPlainObject(raw)) return { error: t('请求参数必须是对象') }

  const options: Record<string, any> = {}
  const provider = cleanText(raw.provider, 120)
  const model = cleanText(raw.model, 200)
  if (provider) options.provider = provider
  if (model) options.model = model

  const workspacePath = cleanText(raw.workspacePath, 4096)
  if (workspacePath) {
    if (!path.isAbsolute(workspacePath)) {
      return { error: t('工作目录必须是绝对路径') }
    }
    try {
      if (!fs.statSync(workspacePath).isDirectory()) {
        return { error: t('工作目录不存在或不是目录') }
      }
    } catch {
      return { error: t('工作目录不存在或无法访问') }
    }
    options.workspacePath = path.resolve(workspacePath)
  }

  const chatOnly = config?.ai?.agent?.chat_only === true
  options.toolsEnabled = raw.toolsEnabled !== false && !chatOnly
  options.approvalPolicy = resolveApprovalPolicy(raw, config)
  options.allowedTools = normalizeToolAllowlist(raw.allowedTools)

  if (typeof raw.thinking === 'boolean') options.thinking = raw.thinking
  const contextSummary = cleanText(raw.contextSummary, 20000)
  if (contextSummary) options.contextSummary = contextSummary
  const taskContext = sanitizeTaskContext(raw.taskContext)
  if (taskContext) options.taskContext = taskContext

  const conversationId = cleanText(raw.conversationId, 128)
  if (conversationId) options.conversationId = conversationId
  const requestId = cleanText(raw.requestId, 128)
  if (requestId) options.requestId = requestId

  const configMaxIterations = normalizeAiAgentMaxIterations(config?.ai?.agent?.max_iterations)
  const requestedIterations = Math.floor(Number(raw.maxIterations))
  if (Number.isFinite(requestedIterations) && requestedIterations > 0) {
    options.maxIterations = Math.min(configMaxIterations, Math.max(1, requestedIterations))
  }
  const configTimeoutMs = normalizeAiAgentTimeoutMin(config?.ai?.agent?.timeout_min) * 60 * 1000
  const requestedTimeout = Math.floor(Number(raw.agentTimeout))
  if (Number.isFinite(requestedTimeout) && requestedTimeout > 0) {
    options.agentTimeout = Math.min(configTimeoutMs, Math.max(1000, requestedTimeout))
  }

  const keepRecent = Math.floor(Number(raw.keepRecent))
  if (Number.isFinite(keepRecent) && keepRecent > 0) {
    options.keepRecent = Math.min(20, Math.max(2, keepRecent))
  }

  return { options }
}
