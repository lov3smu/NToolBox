import fs from 'node:fs'
import { BrowserWindow, dialog } from 'electron'
import { log } from '../../utils'
import { t } from '../../services/i18n'
import { getConfig, patchConfig } from '../../services/config'
import { chat, chatStream, compressChatContext } from '../../services/agent/chat'
import {
  clearChatSessionMessages,
  deleteChatSession,
  importChatSessions,
  loadChatMessagePage,
  loadChatSessionMetaRows,
  loadChatSessionSummaries,
  searchChatMessages,
  saveChatSession
} from '../../services/sqlite/chatRepository'
import {
  checkoutGitBranch,
  createGitBranch,
  getWorkspaceInfo,
  listGitBranches,
  openWorkspaceItem
} from '../../services/agent/workspace'
import {
  KNOWLEDGE_FILE_EXTENSIONS,
  getMemoryOverview,
  addMemory,
  updateMemory,
  removeMemory,
  clearMemory,
  clearProjectMemory,
  addKnowledgeSource,
  removeKnowledgeSource,
  setKnowledgeSourceEnabled,
  searchKnowledge
} from '../../services/agent/memory'
import { sanitizeSessionAttachments } from '../../services/agent/chatAttachments'
import { createSnapshotStore, restoreSnapshot } from '../../services/agent/snapshots'
import { createToolResultStore, readToolResult } from '../../services/agent/toolResults'
import {
  countRunTracesByWorkspace,
  createRunTrace,
  listRunTraces,
  readRunTrace,
  writeRunTraceFile
} from '../../services/agent/runTrace'
import { evaluateStoredRunTrace, pickAndEvaluateRunTrace } from '../../services/agent/traceEval'
import {
  normalizeAiToolResultMaxKb,
  normalizeAiToolResultRetentionDays,
  normalizeAiToolResultRunKb,
  normalizeMcpToolGrants,
  normalizeToolGrants
} from '../../../shared/aiBehavior'
import { IPC_CHANNELS, IPC_EVENTS } from '../../../shared/ipc'
import { notify } from '../../services/notifications'
import { detectLocalModels } from '../../services/ai/localModels'
import { sanitizeFileSegment } from '../../../shared/backupTasks'
import { getDialogParentWindow } from './common'

const APPROVAL_TIMEOUT_MS = 120000
const STEER_MAX_LENGTH = 4000
const STEER_QUEUE_LIMIT = 10

export function registerChatHandlers(handle) {
  const activeChatStreams = new Map<any, any>()
  const pendingApprovals = new Map<any, any>()

  handle(IPC_CHANNELS.chat, async (_event, messages, options) => {
    return await chat(messages, options)
  })

  handle(IPC_CHANNELS.chatStream, async (event, messages, options: any = {}) => {
    const requestId = options.requestId || `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const controller = { cancelled: false, paused: false, instructions: [] }
    activeChatStreams.set(requestId, controller)
    const sendChunk = (payload) => {
      if (event.sender.isDestroyed()) return
      const eventPayload = typeof payload === 'string' ? { kind: 'content', text: payload } : payload
      event.sender.send(IPC_EVENTS.chatStreamChunk, { requestId, ...eventPayload })
    }

    const snapshots = createSnapshotStore(requestId, {
      conversationId: options.conversationId,
      workspacePath: options.workspacePath
    })
    const budgetConfig = getConfig()
    const toolResults = createToolResultStore(requestId, {
      maxResultChars: normalizeAiToolResultMaxKb(budgetConfig.ai.tool_result.max_kb) * 1024,
      maxRunChars: normalizeAiToolResultRunKb(budgetConfig.ai.tool_result.run_kb) * 1024,
      retentionMs: normalizeAiToolResultRetentionDays(budgetConfig.ai.tool_result.retention_days) * 24 * 60 * 60 * 1000
    })
    const trace = createRunTrace(requestId, {
      provider: options.provider,
      model: options.model,
      workspacePath: options.workspacePath,
      conversationId: options.conversationId,
      approvalPolicy: options.approvalPolicy,
      toolsEnabled: options.toolsEnabled !== false
    })
    const allowedTools = new Set(Array.isArray(options.allowedTools) ? options.allowedTools.filter(Boolean) : [])
    const persistentMcpGrants = new Set(normalizeMcpToolGrants(getConfig().ai.agent.mcp_tool_grants))
    const persistentToolGrants = new Set(normalizeToolGrants(getConfig().ai.agent.tool_grants))
    const isPersistableGrant = (key) => Boolean(key) && !String(key).startsWith('run-command')
    const approvalsForRequest = new Set<any>()
    let approvalNotifiedFlag: any = false

    ;(controller as any).settleApprovals = () => {
      for (const approvalId of [...approvalsForRequest]) {
        const settle = pendingApprovals.get(approvalId)
        if (settle) settle({ approved: false, reason: 'cancelled' })
      }
    }

    const requestApproval = (request) => {
      if (event.sender.isDestroyed()) {
        return Promise.resolve({ approved: false, reason: 'cancelled' })
      }
      if (controller.cancelled) return Promise.resolve({ approved: false, reason: 'cancelled' })

      const approvalId = `approval-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      return new Promise((resolve) => {
        const settle = (decision) => {
          if (!pendingApprovals.has(approvalId)) return
          pendingApprovals.delete(approvalId)
          approvalsForRequest.delete(approvalId)
          clearTimeout(timer)
          if (decision?.approved && request?.key && (decision.always || decision.session)) {
            allowedTools.add(request.key)
          }
          if (decision?.always && isPersistableGrant(request?.key)) {
            if (request.key.startsWith('mcp:')) {
              if (!persistentMcpGrants.has(request.key)) {
                persistentMcpGrants.add(request.key)
                patchConfig({ ai: { agent: { mcp_tool_grants: [...persistentMcpGrants] } } }).catch((error) => {
                  log.warn('保存 MCP 常驻授权失败:', error.message)
                })
              }
            } else if (!persistentToolGrants.has(request.key)) {
              persistentToolGrants.add(request.key)
              patchConfig({ ai: { agent: { tool_grants: [...persistentToolGrants] } } }).catch((error) => {
                log.warn('保存工具常驻授权失败:', error.message)
              })
            }
          }
          if (!event.sender.isDestroyed()) {
            event.sender.send(IPC_EVENTS.chatApprovalResolved, {
              requestId,
              approvalId,
              reason: decision?.approved ? 'allowed' : decision?.reason || 'denied'
            })
          }
          resolve(decision)
        }

        const timer = setTimeout(() => {
          settle({ approved: false, reason: 'timeout' })
        }, APPROVAL_TIMEOUT_MS)
        if (typeof timer.unref === 'function') timer.unref()

        pendingApprovals.set(approvalId, settle)
        approvalsForRequest.add(approvalId)

        // 取消可能发生在审批卡片弹出前的准备阶段，登记后立即复核
        if (controller.cancelled) {
          settle({ approved: false, reason: 'cancelled' })
          return
        }

        try {
          event.sender.send(IPC_EVENTS.chatApprovalRequest, {
            requestId,
            approvalId,
            tool: request?.tool,
            risk: request?.risk,
            key: request?.key,
            summary: request?.summary,
            arguments: request?.arguments,
            preview: request?.preview ?? null,
            allowRemember: request?.allowRemember !== false,
            allowPersistent: request?.allowRemember !== false && isPersistableGrant(request?.key),
            expiresAt: Date.now() + APPROVAL_TIMEOUT_MS,
            timeoutMs: APPROVAL_TIMEOUT_MS
          })
        } catch {
          settle({ approved: false, reason: 'cancelled' })
          return
        }

        // 同一次运行只提醒一次；窗口在前台时卡片可见，无需额外打扰
        if (!approvalNotifiedFlag) {
          const win = BrowserWindow.fromWebContents(event.sender)
          if (!win || !win.isFocused()) {
            approvalNotifiedFlag = true
            void notify('approval_needed', {
              title: t('AI 等待你的授权'),
              body: t('{tool} 操作需要确认后才能继续', { tool: request?.tool || t('工具') }),
              level: 'warning',
              target: options.conversationId ? `/chat?session=${encodeURIComponent(options.conversationId)}` : '/chat'
            })
          }
        }
      })
    }

    try {
      const result: any = await chatStream(
        messages,
        {
          ...options,
          requestId,
          shouldStop: () => controller.cancelled,
          isPaused: () => controller.paused,
          takeInstructions: () => controller.instructions.splice(0),
          snapshots,
          toolResults,
          trace,
          requestApproval,
          isToolAllowed: (key) => allowedTools.has(key) || persistentMcpGrants.has(key) || persistentToolGrants.has(key)
        },
        sendChunk
      )

      await trace.finish({
        status: result?.termination || (result?.success ? 'goal_reached' : 'error'),
        termination: result?.termination || null,
        summary: result?.summary || null,
        usage: result?.usage || null,
        error: result?.error || null,
        content: result?.content || ''
      })

      if (!event.sender.isDestroyed()) {
        event.sender.send(IPC_EVENTS.chatStreamEnd, { requestId, ...result })
      }
      return result
    } finally {
      await trace.finish({ status: 'error', error: '执行中断' })
      for (const approvalId of approvalsForRequest) {
        const settle = pendingApprovals.get(approvalId)
        if (settle) settle({ approved: false, reason: 'cancelled' })
      }
      activeChatStreams.delete(requestId)
    }
  })

  handle(IPC_CHANNELS.respondChatApproval, async (_event, approvalId, decision) => {
    const settle = pendingApprovals.get(approvalId)
    if (!settle) return { ok: false, reason: 'settled' }
    const action = decision?.decision || (decision?.approved ? 'allow_once' : 'deny')
    if (action === 'deny') {
      settle({ approved: false, reason: decision?.reason || 'denied' })
      return { ok: true, reason: 'denied' }
    }
    settle({ approved: true, session: action === 'allow_session', always: action === 'allow_always' })
    return { ok: true, reason: 'allowed' }
  })

  handle(IPC_CHANNELS.cancelChatStream, async (_event, requestId) => {
    const controller = activeChatStreams.get(requestId)
    if (!controller) return false
    controller.cancelled = true
    controller.paused = false
    if (typeof (controller as any).settleApprovals === 'function') controller.settleApprovals()
    return true
  })

  handle(IPC_CHANNELS.chatSteer, async (event, requestId, text) => {
    const controller = activeChatStreams.get(requestId)
    if (!controller) return { ok: false, reason: 'not-running' }
    const value = typeof text === 'string' ? text.trim() : ''
    if (!value) return { ok: false, reason: 'empty' }
    if (value.length > STEER_MAX_LENGTH) return { ok: false, reason: 'too-long' }
    if (controller.instructions.length >= STEER_QUEUE_LIMIT) return { ok: false, reason: 'queue-full' }
    controller.instructions.push(value)
    if (!event.sender.isDestroyed()) {
      event.sender.send(IPC_EVENTS.chatStreamChunk, {
        requestId,
        kind: 'status',
        text: t('已收到补充指令，将在下一步生效'),
        source: 'system'
      })
    }
    return { ok: true }
  })

  handle(IPC_CHANNELS.chatPauseStream, async (_event, requestId) => {
    const controller = activeChatStreams.get(requestId)
    if (!controller || controller.cancelled) return false
    controller.paused = true
    return true
  })

  handle(IPC_CHANNELS.isChatStreamActive, async (_event, requestId) => {
    return activeChatStreams.has(requestId)
  })

  handle(IPC_CHANNELS.rollbackChatRun, async (_event, requestId) => {
    if (!requestId || typeof requestId !== 'string') {
      return { success: false, error: '缺少运行标识' }
    }
    return await restoreSnapshot(requestId)
  })

  handle(IPC_CHANNELS.listRunTraces, async (_event, options) => {
    return await listRunTraces(options)
  })

  handle(IPC_CHANNELS.runTraceStats, async () => {
    return await countRunTracesByWorkspace()
  })

  handle(IPC_CHANNELS.readRunTrace, async (_event, runId) => {
    if (!runId || typeof runId !== 'string') {
      return { success: false, error: '缺少运行标识' }
    }
    return await readRunTrace(runId)
  })

  handle(IPC_CHANNELS.agentToolResult, async (_event, resultId, options) => {
    if (!resultId || typeof resultId !== 'string') {
      return { success: false, error: t('缺少结果标识') }
    }
    return await readToolResult(resultId, options)
  })

  handle(IPC_CHANNELS.exportRunTrace, async (_event, runId) => {
    if (!runId || typeof runId !== 'string') {
      return { canceled: false, success: false, error: t('缺少运行标识') }
    }
    const trace = await readRunTrace(runId)
    if (!trace.success) {
      return { canceled: false, success: false, error: trace.error }
    }
    const result: any = await dialog.showSaveDialog(getDialogParentWindow(), {
      title: t('导出运行轨迹'),
      defaultPath: `agent-run-${runId}.json`,
      filters: [
        { name: t('JSON 文件'), extensions: ['json'] },
        { name: t('所有文件'), extensions: ['*'] }
      ]
    })
    if (result.canceled || !result.filePath) {
      return { canceled: true }
    }
    const written = await writeRunTraceFile(runId, result.filePath)
    return { canceled: false, ...written, filePath: result.filePath }
  })

  handle(IPC_CHANNELS.evaluateRunTrace, async (_event, runId) => {
    if (!runId || typeof runId !== 'string') {
      return { success: false, error: t('缺少运行标识') }
    }
    return await evaluateStoredRunTrace(runId)
  })

  handle(IPC_CHANNELS.importRunTraceEval, async () => await pickAndEvaluateRunTrace(getDialogParentWindow()))

  handle(IPC_CHANNELS.compressChatContext, async (_event, messages, options) => {
    return await compressChatContext(messages, options)
  })

  handle(IPC_CHANNELS.chatSessionMetas, async () => await loadChatSessionMetaRows())

  handle(IPC_CHANNELS.aiDetectLocalModels, async () => await detectLocalModels())

  handle(IPC_CHANNELS.chatSessionSummaries, async (_event, options) => await loadChatSessionSummaries(options))

  handle(IPC_CHANNELS.chatSearchMessages, async (_event, options) => await searchChatMessages(options))

  handle(IPC_CHANNELS.chatExportMarkdown, async (_event, payload) => {
    const markdown = typeof payload?.markdown === 'string' ? payload.markdown : ''
    if (!markdown.trim()) return { canceled: false, success: false, error: t('没有可导出的内容') }
    const name = sanitizeFileSegment(payload?.fileName || payload?.title || 'chat')
    const result: any = await dialog.showSaveDialog(getDialogParentWindow(), {
      title: t('导出会话为 Markdown'),
      defaultPath: `${name}.md`,
      filters: [
        { name: t('Markdown 文件'), extensions: ['md'] },
        { name: t('所有文件'), extensions: ['*'] }
      ]
    })
    if (result.canceled || !result.filePath) return { canceled: true }
    try {
      await fs.promises.writeFile(result.filePath, markdown, 'utf8')
      return { canceled: false, success: true, filePath: result.filePath }
    } catch (error) {
      return { canceled: false, success: false, error: error?.message || t('导出失败') }
    }
  })

  handle(IPC_CHANNELS.chatImportSessions, async (_event, sessions) => {
    const config = getConfig()
    const list = (Array.isArray(sessions) ? sessions : []).map((session) => sanitizeSessionAttachments(session, config))
    return await importChatSessions(list)
  })

  handle(IPC_CHANNELS.chatSaveSession, async (_event, session) => {
    return await saveChatSession(sanitizeSessionAttachments(session, getConfig()))
  })

  handle(IPC_CHANNELS.chatClearMessages, async (_event, id) => {
    const cleared = await clearChatSessionMessages(id)
    if (cleared) {
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) win.webContents.send(IPC_EVENTS.chatSessionsCleared, String(id))
      }
    }
    return cleared
  })

  handle(IPC_CHANNELS.chatDeleteSession, async (_event, id) => await deleteChatSession(id))

  handle(IPC_CHANNELS.chatMessagePage, async (_event, options) => await loadChatMessagePage(options))

  handle(IPC_CHANNELS.workspaceInfo, async (_event, workspacePath) => {
    return await getWorkspaceInfo(workspacePath)
  })

  handle(IPC_CHANNELS.workspaceOpen, async (_event, workspacePath, targetPath) => {
    return await openWorkspaceItem(workspacePath, targetPath)
  })

  handle(IPC_CHANNELS.workspaceBranches, async (_event, workspacePath) => {
    return await listGitBranches(workspacePath)
  })

  handle(IPC_CHANNELS.workspaceCheckoutBranch, async (_event, workspacePath, branch) => {
    return await checkoutGitBranch(workspacePath, branch)
  })

  handle(IPC_CHANNELS.workspaceCreateBranch, async (_event, workspacePath, branch) => {
    return await createGitBranch(workspacePath, branch)
  })

  handle(IPC_CHANNELS.memorySelectFiles, async () => {
    const result: any = await dialog.showOpenDialog(getDialogParentWindow(), {
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: t('文本与文档'), extensions: [...KNOWLEDGE_FILE_EXTENSIONS] },
        { name: t('所有文件'), extensions: ['*'] }
      ]
    })
    return { canceled: result.canceled, paths: result.filePaths || [] }
  })

  handle(IPC_CHANNELS.memoryOverview, async (_event, workspacePath) => {
    return await getMemoryOverview(workspacePath)
  })

  handle(IPC_CHANNELS.memoryAdd, async (_event, input) => {
    return await addMemory(input)
  })

  handle(IPC_CHANNELS.memoryUpdate, async (_event, input) => {
    return await updateMemory(input)
  })

  handle(IPC_CHANNELS.memoryRemove, async (_event, input) => {
    return await removeMemory(input)
  })

  handle(IPC_CHANNELS.memoryClear, async (_event, input) => {
    return await clearMemory(input)
  })

  handle(IPC_CHANNELS.memoryClearProject, async (_event, workspacePath) => {
    return await clearProjectMemory(workspacePath)
  })

  handle(IPC_CHANNELS.memoryKnowledgeAdd, async (_event, input) => {
    return await addKnowledgeSource(input)
  })

  handle(IPC_CHANNELS.memoryKnowledgeRemove, async (_event, id) => {
    return await removeKnowledgeSource(id)
  })

  handle(IPC_CHANNELS.memoryKnowledgeToggle, async (_event, id, enabled) => {
    return await setKnowledgeSourceEnabled(id, enabled)
  })

  handle(IPC_CHANNELS.memoryKnowledgeSearch, async (_event, input) => {
    return await searchKnowledge(input)
  })
}
