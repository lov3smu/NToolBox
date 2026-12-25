import { t } from '@/i18n'

import { computed, nextTick, onUnmounted, ref } from 'vue'
import {
  cancelChatStream,
  chatPauseStream,
  chatSteer,
  chatStream,
  compressChatContext,
  isChatStreamActive,
  onChatApprovalRequest,
  onChatApprovalResolved,
  onChatStreamChunk,
  onChatStreamEnd,
  respondChatApproval,
  rollbackChatRun
} from '@/ipc'
import { applyStreamingContent, createMessageId, finalizeContent, toApiMessage } from '@/views/chat/chatContent'
import { formatTokens } from './useChatUsage'

// 停止请求成功后等待流结束事件的最长时间；超时后本地兜底复位，避免 UI 永远卡在运行中
const STOP_FALLBACK_MS = 3000

export function useChatStream({
  sessions,
  currentSessionId,
  currentSession,
  inputText,
  editingMessageIndex,
  attachments,
  hasCurrentApiKey,
  currentProvider,
  selectedProvider,
  selectedModel,
  modelSupportsThinking,
  thinkingMode,
  approvalMode,
  compressThreshold,
  compressKeepRecent,
  contextPanelOpen,
  contextWindowSize,
  pendingStream,
  persistPendingStream,
  saveSessions,
  ensureSessionMessages = async (_session) => true,
  markStreamInterrupted,
  clearDraft,
  createNewChat,
  finishMessageTiming,
  scrollToBottom,
  followBottom = scrollToBottom,
  refreshWorkspaceInfo,
  refreshRunStats,
  resizeInput,
  showSuccess,
  showError,
  toggleContextPanel,
  chatVisible
}) {
  const EMPTY_PHASE = Object.freeze({ phase: '', text: '', at: 0, iteration: 0 })
  const runStatusBySession = ref<Record<string, any>>({})
  const runs = new Map<any, any>()
  const resumingRequests = new Set<string>()
  const inFlightApprovalIds = new Set<string>()
  const resolvedApprovalIds = new Set<string>()
  const clockNow = ref(Date.now())
  let clockTimer: any = null
  let disposed = false

  const currentRunStatus = computed(() => runStatusBySession.value[currentSessionId.value] || null)
  const loading = computed(() => Boolean(currentRunStatus.value))
  const sessionLoading = loading
  const currentRequestId = computed(() => String(currentRunStatus.value?.requestId || ''))
  const runDeadline = computed(() => currentRunStatus.value?.deadline || null)
  const runElapsedMs = computed(() => {
    if (!currentRunStatus.value) return 0
    return Math.max(0, clockNow.value - Number(currentRunStatus.value.startedAt || 0))
  })
  const runPhase = computed(() => currentRunStatus.value?.phase || EMPTY_PHASE)
  const chatTab = ref('chat')
  const traceFocusId = ref('')
  const tracePanelKey = ref(0)
  const rollbackTarget = ref(null)
  const rollbackBusy = ref(false)
  const compressBusy = ref(false)

  function startClock() {
    if (clockTimer) return
    clockTimer = setInterval(() => {
      clockNow.value = Date.now()
    }, 1000)
  }

  function stopClock() {
    if (clockTimer) clearInterval(clockTimer)
    clockTimer = null
  }

  function pendingEntries() {
    const value: any = pendingStream?.value
    const list = Array.isArray(value) ? value : value && typeof value === 'object' ? [value] : []
    return list.filter(
      (entry) =>
        entry &&
        typeof entry.requestId === 'string' &&
        entry.requestId &&
        typeof entry.sessionId === 'string' &&
        entry.sessionId
    )
  }

  function addPendingStream(run) {
    const entries = pendingEntries().filter(
      (entry) => entry.requestId !== run.requestId && entry.sessionId !== run.sessionId
    )
    persistPendingStream([...entries, { requestId: run.requestId, sessionId: run.sessionId }])
  }

  function removePendingStream(requestId) {
    const entries = pendingEntries()
    const next = entries.filter((entry) => entry.requestId !== requestId)
    if (next.length !== entries.length) persistPendingStream(next)
  }

  function getRunStatus(run) {
    if (!run) return null
    const status = runStatusBySession.value[run.sessionId]
    return status && status.requestId === run.requestId ? status : null
  }

  function updateRunStatus(run, updater) {
    const status = getRunStatus(run)
    if (!status) return
    runStatusBySession.value = {
      ...runStatusBySession.value,
      [run.sessionId]: updater(status)
    }
  }

  function setRunPhase(run, phase, text, options: any = {}) {
    const iteration =
      options.iteration === undefined ? undefined : Math.max(0, Math.floor(Number(options.iteration) || 0))
    updateRunStatus(run, (status) => ({
      ...status,
      phase: {
        phase,
        text,
        at: Number(options.at) || Date.now(),
        iteration: iteration === undefined ? Number(status.phase?.iteration) || 0 : iteration
      }
    }))
  }

  function setRunPhaseIfChanged(run, phase, text) {
    const status = getRunStatus(run)
    if (!status) return
    if (status.phase?.phase === phase && status.phase?.text === text) return
    setRunPhase(run, phase, text)
  }

  function addRunStatus(run, phase, text, startedAt) {
    runStatusBySession.value = {
      ...runStatusBySession.value,
      [run.sessionId]: {
        requestId: run.requestId,
        sessionId: run.sessionId,
        startedAt: Number(startedAt) || Date.now(),
        deadline: null,
        phase: { phase, text, at: Date.now(), iteration: 0 }
      }
    }
    clockNow.value = Date.now()
    startClock()
  }

  function removeRunStatus(run) {
    const status = runStatusBySession.value[run.sessionId]
    if (!status || status.requestId !== run.requestId) return
    const next = { ...runStatusBySession.value }
    delete next[run.sessionId]
    runStatusBySession.value = next
    if (Object.keys(next).length === 0) stopClock()
  }

  function clearStopFallback(run) {
    if (run?.stopFallbackTimer) clearTimeout(run.stopFallbackTimer)
    if (run) run.stopFallbackTimer = null
  }

  function flushPendingChunks(run) {
    if (run?.chunkTimer) {
      clearTimeout(run.chunkTimer)
      run.chunkTimer = null
    }
    if (!run?.pendingChunks?.length) return
    const batch = run.pendingChunks
    run.pendingChunks = []
    for (const payload of batch) handleStreamChunk(run, payload)
  }

  function updateSessionTitle(sessionId, firstMessage) {
    const session = sessions.value.find((s) => s.id === sessionId)
    if (session && (!session.title || session.title === t('新会话')) && firstMessage) {
      session.title = firstMessage.slice(0, 20) + (firstMessage.length > 20 ? '...' : '')
    }
  }

  function mergeUsage(session, usage) {
    if (!session || !usage) return
    if (!session.usage) {
      session.usage = {
        prompt_tokens: 0,
        completion_tokens: 0,
        total_tokens: 0,
        cached_tokens: 0,
        calls: 0,
        costUSD: 0,
        estimated: false
      }
    }
    const target = session.usage
    target.prompt_tokens += Number(usage.prompt_tokens) || 0
    target.completion_tokens += Number(usage.completion_tokens) || 0
    target.total_tokens += Number(usage.total_tokens) || 0
    target.cached_tokens = (Number(target.cached_tokens) || 0) + (Number(usage.cached_tokens) || 0)
    target.calls += Number(usage.calls) || 0
    target.costUSD = Math.round(((Number(target.costUSD) || 0) + (Number(usage.costUSD) || 0)) * 1000000) / 1000000
    if (usage.estimated) target.estimated = true
  }

  function applyEditedMessage(session) {
    const index = editingMessageIndex?.value
    if (!Number.isInteger(index) || index < 0 || index >= session.messages.length) return
    const removed = session.messages.splice(index)
    if (session.context && (Number(session.context.upToIndex) || 0) > index) delete session.context
    if (!session.usage) return
    const target = session.usage
    for (const message of removed) {
      const usage = message.usage
      if (!usage) continue
      target.prompt_tokens = Math.max(0, (Number(target.prompt_tokens) || 0) - (Number(usage.prompt_tokens) || 0))
      target.completion_tokens = Math.max(
        0,
        (Number(target.completion_tokens) || 0) - (Number(usage.completion_tokens) || 0)
      )
      target.total_tokens = Math.max(0, (Number(target.total_tokens) || 0) - (Number(usage.total_tokens) || 0))
      target.cached_tokens = Math.max(0, (Number(target.cached_tokens) || 0) - (Number(usage.cached_tokens) || 0))
      target.calls = Math.max(0, (Number(target.calls) || 0) - (Number(usage.calls) || 0))
      target.costUSD = Math.max(0, (Number(target.costUSD) || 0) - (Number(usage.costUSD) || 0))
    }
  }

  function handleStreamChunk(run, payload) {
    if (!payload || !run) return
    const message = run.assistantMessage
    const sessionId = run.sessionId
    const event = typeof payload === 'string' ? { kind: 'content', text: payload } : payload

    if (event.kind === 'thinking') {
      setRunPhaseIfChanged(run, 'thinking', t('模型正在思考或生成回复'))
      message.nativeThinking = (message.nativeThinking || '') + (event.text || '')
      applyStreamingContent(message)
    } else if (event.kind === 'content') {
      setRunPhaseIfChanged(run, 'streaming', t('正在生成回复'))
      message.rawContent = (message.rawContent || '') + (event.text || '')
      applyStreamingContent(message)
    } else if (event.kind === 'phase') {
      setRunPhase(run, String(event.phase || ''), String(event.text || ''), {
        iteration: Number(event.iteration) || 0,
        at: Number(event.at) || Date.now()
      })
    } else if (event.kind === 'tool_start') {
      setRunPhaseIfChanged(run, 'tool_execution', t('正在执行工具'))
      if (!message.steps) message.steps = []
      message.steps.push({
        id: event.id || `${Date.now()}-${message.steps.length}`,
        name: event.name || t('工具'),
        arguments: event.arguments || '',
        scope: event.scope || '',
        status: 'running',
        statusText: t('执行中')
      })
    } else if (event.kind === 'tool_end') {
      const steps = message.steps || []
      let step = null
      for (let i = steps.length - 1; i >= 0; i -= 1) {
        if (steps[i].status === 'running' && (!event.id || steps[i].id === event.id)) {
          step = steps[i]
          break
        }
      }
      if (!step && event.denied) {
        if (!message.steps) message.steps = []
        message.steps.push({
          id: event.id || `${Date.now()}-${message.steps.length}`,
          name: event.name || t('工具'),
          arguments: '',
          scope: event.scope || '',
          status: 'denied',
          statusText: t('已拒绝')
        })
        step = message.steps[message.steps.length - 1]
      }
      if (step) {
        step.status = event.denied ? 'denied' : event.success ? 'success' : 'error'
        step.statusText = event.denied ? t('已拒绝') : event.success ? t('完成') : t('失败')
        step.duration = event.duration
        step.result = event.result || ''
        step.truncated = Boolean(event.truncated)
        step.resultId = event.resultId || ''
        step.untrusted = Boolean(event.untrusted)
        step.injectionSuspected = Boolean(event.injectionSuspected)
        step.metadata = event.metadata || null
        if (event.scope) step.scope = event.scope
      }
    } else if (event.kind === 'plan') {
      message.plan = event.plan || null
    } else if (event.kind === 'reflection') {
      if (!message.reflections) message.reflections = []
      message.reflections.push({
        name: event.name || '',
        status: event.status || 'warning',
        text: event.text || ''
      })
    } else if (event.kind === 'summary') {
      message.summary = event.summary || null
    } else if (event.kind === 'usage') {
      message.usage = event.usage || null
    } else if (event.kind === 'progress') {
      message.progress = {
        iteration: Number(event.iteration) || 0,
        maxIterations: Number(event.maxIterations) || 0,
        remainingSteps: Number(event.remainingSteps) || 0
      }
    } else if (event.kind === 'status') {
      if (!message.notices) message.notices = []
      message.notices.push({ text: event.text, source: event.source || 'model' })
    } else if (event.kind === 'deadline') {
      updateRunStatus(run, (status) => ({
        ...status,
        deadline: {
          elapsedMs: Number(event.elapsedMs) || 0,
          timeoutMs: Number(event.timeoutMs) || 0
        }
      }))
    }
    if (!sessionId || currentSessionId.value === sessionId) followBottom()
  }

  async function respondApproval(approval, decision) {
    const approvalId = typeof approval?.approvalId === 'string' ? approval.approvalId : ''
    if (!approval || approval.status !== 'pending' || (approvalId && inFlightApprovalIds.has(approvalId))) return
    const statusByDecision = { deny: 'denied', allow_always: 'always', allow_session: 'session', allow_once: 'allowed' }
    const optimisticStatus = statusByDecision[decision] || 'allowed'
    if (approvalId) inFlightApprovalIds.add(approvalId)
    approval.status = optimisticStatus
    try {
      const result = await respondChatApproval(approval.approvalId, { decision })
      if (!(result === true || result?.ok)) {
        if (!(approvalId && resolvedApprovalIds.has(approvalId)) && approval.status === optimisticStatus) {
          approval.status = 'expired'
        }
        return
      }
    } catch {
      if (!(approvalId && resolvedApprovalIds.has(approvalId)) && approval.status === optimisticStatus) {
        approval.status = 'pending'
      }
    } finally {
      if (approvalId) {
        inFlightApprovalIds.delete(approvalId)
        resolvedApprovalIds.delete(approvalId)
      }
    }
  }

  function requestRollback(message) {
    if (!message?.runId) return
    rollbackTarget.value = message
  }

  function switchChatTab(tab) {
    chatTab.value = ['tasks', 'traces', 'memory', 'cost'].includes(tab) ? tab : 'chat'
    if (chatTab.value !== 'chat' && contextPanelOpen.value) toggleContextPanel()
  }

  function openRunTrace(message) {
    traceFocusId.value = message?.traceId || message?.runId || ''
    tracePanelKey.value += 1
    chatTab.value = 'traces'
  }

  async function confirmRollback() {
    const message = rollbackTarget.value
    rollbackTarget.value = null
    if (!message?.runId || rollbackBusy.value) return
    rollbackBusy.value = true
    try {
      const result = await rollbackChatRun(message.runId)
      if (result?.success) {
        message.rolledBack = true
        showSuccess(t('已撤销 {p0} 个文件的修改', { p0: result.restored || 0 }))
        saveSessions(currentSession.value?.id)
        if (currentSession.value?.workspace) refreshWorkspaceInfo()
      } else {
        showError(result?.error || t('撤销失败'))
      }
    } finally {
      rollbackBusy.value = false
    }
  }

  function cleanupRun(run, { keepPending = false }: { keepPending?: boolean } = {}) {
    clearStopFallback(run)
    if (run.chunkTimer) {
      clearTimeout(run.chunkTimer)
      run.chunkTimer = null
    }
    for (const remove of run.cleanup || []) {
      try {
        if (typeof remove === 'function') remove()
      } catch {
        // 监听器已不可用
      }
    }
    run.cleanup = []
    runs.delete(run.requestId)
    removeRunStatus(run)
    if (!keepPending) removePendingStream(run.requestId)
  }

  function finishRun(run, result) {
    if (runs.get(run.requestId) !== run) return
    clearStopFallback(run)
    flushPendingChunks(run)
    cleanupRun(run)
    const { session, assistantMessage, requestId } = run
    assistantMessage.isStreaming = false
    const pageVisible = typeof document === 'undefined' || document.visibilityState === 'visible'
    const visible = currentSessionId.value === session.id && chatVisible?.value !== false && pageVisible
    session.unread = !visible
    finishMessageTiming(assistantMessage)
    finalizeContent(assistantMessage)
    for (const approval of assistantMessage.approvals || []) {
      if (approval.status === 'pending') approval.status = 'expired'
    }
    if (Array.isArray(result.fileChanges) && result.fileChanges.length) {
      assistantMessage.fileChanges = result.fileChanges
      assistantMessage.runId = requestId
    }
    assistantMessage.traceId = result.traceId || requestId

    if (result.plan && !assistantMessage.plan) assistantMessage.plan = result.plan
    if (Array.isArray(result.reflections) && result.reflections.length && !assistantMessage.reflections?.length) {
      assistantMessage.reflections = result.reflections
    }
    if (result.summary && !assistantMessage.summary) assistantMessage.summary = result.summary

    if (result.usage && Number(result.usage.calls) > 0) {
      assistantMessage.usage = result.usage
      mergeUsage(session, result.usage)
      const used = Number(result.usage.contextTokens) || Number(result.usage.prompt_tokens) || 0
      if (used > 0) {
        session.contextUsage = { tokens: used, window: result.contextWindow || contextWindowSize.value }
      }
    }

    if (result.paused) {
      assistantMessage.stopped = true
      assistantMessage.paused = true
      if (!assistantMessage.notices) assistantMessage.notices = []
      assistantMessage.notices.push({ text: t('已暂停 · 可继续'), source: 'system' })
    } else if (result.cancelled && !assistantMessage.stopped) {
      assistantMessage.stopped = true
      if (!assistantMessage.notices) assistantMessage.notices = []
      assistantMessage.notices.push({ text: t('已停止 · 可继续'), source: 'system' })
    } else if (!result.cancelled && !result.success) {
      const prefix = assistantMessage.content ? `${assistantMessage.content}\n\n` : ''
      const hint = result.hint ? `\n\n${result.hint}` : ''
      assistantMessage.content = t('{p0}错误: {p1}{p2}', { p0: prefix, p1: result.error, p2: hint })
    }

    session.updatedAt = Date.now()
    saveSessions(session.id)
    if (currentSessionId.value === session.id && session.workspace) refreshWorkspaceInfo()
    refreshRunStats()
    if (currentSessionId.value === session.id) followBottom()
  }

  function failRun(run, error) {
    if (runs.get(run.requestId) !== run) return
    clearStopFallback(run)
    flushPendingChunks(run)
    cleanupRun(run)
    const { session, assistantMessage } = run
    assistantMessage.isStreaming = false
    session.unread = currentSessionId.value !== session.id
    finishMessageTiming(assistantMessage)
    assistantMessage.content = t('请求失败: {p0}', { p0: error?.message || String(error) })
    saveSessions(session.id)
    if (currentSessionId.value === session.id) followBottom()
  }

  function attachStreamListeners(run) {
    const { session, assistantMessage, requestId } = run
    run.cleanup = run.cleanup || []

    // 流式分片按帧间隔批量合并，避免每个 token 触发整棵消息列表重渲染
    run.cleanup.push(
      onChatStreamChunk((payload) => {
        if (!payload || payload.requestId !== requestId || runs.get(requestId) !== run) return
        run.pendingChunks.push(payload)
        if (!run.chunkTimer) run.chunkTimer = setTimeout(() => flushPendingChunks(run), 48)
      })
    )

    run.cleanup.push(
      onChatApprovalRequest((payload) => {
        if (!payload || payload.requestId !== requestId || runs.get(requestId) !== run) return
        if (!assistantMessage.approvals) assistantMessage.approvals = []
        assistantMessage.approvals.push({
          approvalId: payload.approvalId,
          tool: payload.tool || t('工具'),
          risk: payload.risk || 'write',
          key: payload.key || '',
          summary: payload.summary || '',
          arguments: payload.arguments || {},
          preview: payload.preview || null,
          allowRemember: payload.allowRemember !== false,
          allowPersistent: payload.allowPersistent === true,
          expiresAt: Number(payload.expiresAt) || 0,
          timeoutMs: Number(payload.timeoutMs) || 0,
          status: 'pending'
        })
        if (currentSessionId.value === session.id) followBottom()
      })
    )

    run.cleanup.push(
      onChatApprovalResolved((payload) => {
        if (!payload || payload.requestId !== requestId || runs.get(requestId) !== run) return
        const approval = (assistantMessage.approvals || []).find((item) => item.approvalId === payload.approvalId)
        if (!approval) return
        const reason = payload.reason
        if (reason !== 'timeout' && reason !== 'cancelled' && reason !== 'denied' && reason !== 'allowed') return
        if (approval.approvalId && inFlightApprovalIds.has(approval.approvalId)) {
          resolvedApprovalIds.add(approval.approvalId)
        }
        if (reason === 'timeout') approval.status = 'expired_timeout'
        else if (reason === 'cancelled') approval.status = 'expired_cancel'
        else if (reason === 'denied') approval.status = 'denied'
        else if (!['allowed', 'always', 'session'].includes(approval.status)) approval.status = 'allowed'
      })
    )

    run.cleanup.push(
      onChatStreamEnd((result) => {
        if (!result || result.requestId !== requestId || runs.get(requestId) !== run) return
        finishRun(run, result)
      })
    )
  }

  function createRunRecord(session, assistantMessage, requestId) {
    return {
      requestId,
      sessionId: session.id,
      session,
      assistantMessage,
      pendingChunks: [],
      chunkTimer: null,
      stopFallbackTimer: null,
      cleanup: []
    }
  }

  function beginRun(run, phase, text, startedAt) {
    runs.set(run.requestId, run)
    addRunStatus(run, phase, text, startedAt)
    attachStreamListeners(run)
    addPendingStream(run)
  }

  async function resumePendingStream() {
    const entries = pendingEntries()
    for (const { requestId, sessionId } of entries) {
      if (runs.has(requestId) || resumingRequests.has(requestId)) continue
      resumingRequests.add(requestId)
      try {
        const session = sessions.value.find((item) => item.id === sessionId)
        if (!session) {
          removePendingStream(requestId)
          continue
        }
        let loaded = false
        try {
          loaded = await ensureSessionMessages(session)
        } catch {
          loaded = false
        }
        if (disposed) continue
        if (!loaded || session.messagesLoaded !== true) continue
        if (runs.has(requestId)) continue
        if (!pendingEntries().some((entry) => entry.requestId === requestId)) continue
        const currentSession = sessions.value.find((item) => item.id === sessionId)
        if (!currentSession) {
          removePendingStream(requestId)
          continue
        }
        const messages = Array.isArray(currentSession.messages) ? currentSession.messages : []
        let assistantIndex = -1
        for (let i = messages.length - 1; i >= 0; i -= 1) {
          const candidate = messages[i]
          if (candidate?.role === 'assistant' && candidate.isStreaming) {
            assistantIndex = i
            break
          }
        }
        if (assistantIndex < 0) {
          removePendingStream(requestId)
          continue
        }
        const assistantMessage = messages[assistantIndex]
        if (assistantIndex < messages.length - 1) {
          // 兼容旧版本把补充指令追加在流式占位之后的数据：恢复时移回占位之前
          const trailing = messages.splice(assistantIndex + 1)
          messages.splice(assistantIndex, 0, ...trailing)
          void saveSessions(currentSession.id)
        }
        if (
          [...runs.values()].some((item) => item.sessionId === sessionId && item.assistantMessage === assistantMessage)
        ) {
          removePendingStream(requestId)
          continue
        }
        if (typeof assistantMessage.rawContent !== 'string') {
          assistantMessage.rawContent = assistantMessage.content || ''
        }
        if (typeof assistantMessage.nativeThinking !== 'string') {
          assistantMessage.nativeThinking = assistantMessage.thinking || ''
        }

        const run = createRunRecord(currentSession, assistantMessage, requestId)
        const startedAt = Number(assistantMessage.startedAt) || Date.now()
        beginRun(run, 'reconnecting', t('正在恢复对话连接'), startedAt)

        let active = false
        try {
          active = await isChatStreamActive(requestId)
        } catch {
          if (runs.get(requestId) === run) cleanupRun(run, { keepPending: true })
          continue
        }
        if (!active && runs.get(requestId) === run) {
          cleanupRun(run)
          markStreamInterrupted(assistantMessage)
          saveSessions(currentSession.id)
          if (currentSessionId.value === currentSession.id) followBottom()
        }
      } finally {
        resumingRequests.delete(requestId)
      }
    }
  }

  async function maybeCompressContext(run) {
    const { session, assistantMessage } = run
    const window = contextWindowSize.value
    const used = Number(session.contextUsage?.tokens) || 0
    const keepRecent = compressKeepRecent.value
    if (!used || used < window * compressThreshold.value) return

    const history = session.messages.slice(0, -1)
    const upToIndex = Number(session.context?.upToIndex) || 0
    if (history.length - upToIndex <= keepRecent + 2) return

    assistantMessage.contextNote = t('上下文较长，正在压缩历史…')
    setRunPhase(run, 'compressing', t('正在压缩历史上下文'))
    if (currentSessionId.value === session.id) followBottom()

    try {
      const result = await compressChatContext(history.slice(upToIndex).map(toApiMessage), {
        provider: session.provider || selectedProvider.value,
        model: session.model || selectedModel.value,
        contextSummary: session.context?.summary || '',
        keepRecent
      })

      if (runs.get(run.requestId) !== run) return

      if (result?.success) {
        if (result.skipped) {
          delete assistantMessage.contextNote
          return
        }
        session.context = {
          summary: result.summary,
          upToIndex: history.length - result.keptCount,
          beforeTokens: result.beforeTokens,
          afterTokens: result.afterTokens,
          omittedCount: result.omittedCount || 0,
          compressedAt: Date.now()
        }
        session.contextUsage = { tokens: result.afterTokens, window }
        if (result.usage) mergeUsage(session, { ...result.usage, calls: 1 })
        assistantMessage.contextNote = result.local
          ? t('上下文已在本地压缩：{p0} → {p1} tokens（保留最近 {p2} 条消息）', {
              p0: formatTokens(result.beforeTokens),
              p1: formatTokens(result.afterTokens),
              p2: result.keptCount
            })
          : t('上下文已压缩：{p0} → {p1} tokens（保留最近 {p2} 条消息）', {
              p0: formatTokens(result.beforeTokens),
              p1: formatTokens(result.afterTokens),
              p2: result.keptCount
            })
        saveSessions(session.id)
      } else {
        assistantMessage.contextNote = t('上下文压缩失败：{p0}，本轮继续使用完整历史', {
          p0: result?.error || t('未知错误')
        })
      }
    } catch (error) {
      if (runs.get(run.requestId) === run) {
        assistantMessage.contextNote = t('上下文压缩失败：{p0}，本轮继续使用完整历史', { p0: error.message })
      }
    }
    if (currentSessionId.value === session.id) followBottom()
  }

  async function compressNow() {
    const session = currentSession.value
    if (!session || loading.value || compressBusy.value) return
    if (!(await ensureSessionMessages(session))) return
    if (disposed) return
    const history = session.messages.slice()
    const upToIndex = Math.min(Number(session.context?.upToIndex) || 0, history.length)
    if (history.length - upToIndex <= compressKeepRecent.value + 1) {
      showSuccess(t('当前上下文较短，无需压缩'))
      return
    }
    compressBusy.value = true
    try {
      const result = await compressChatContext(history.slice(upToIndex).map(toApiMessage), {
        provider: session.provider || selectedProvider.value,
        model: session.model || selectedModel.value,
        contextSummary: session.context?.summary || '',
        keepRecent: compressKeepRecent.value
      })
      if (disposed) return
      if (!result?.success) {
        showError(t('上下文压缩失败：{p0}', { p0: result?.error || t('未知错误') }))
        return
      }
      if (result.skipped) {
        showSuccess(t('当前上下文较短，无需压缩'))
        return
      }
      session.context = {
        summary: result.summary,
        upToIndex: history.length - result.keptCount,
        beforeTokens: result.beforeTokens,
        afterTokens: result.afterTokens,
        omittedCount: result.omittedCount || 0,
        compressedAt: Date.now()
      }
      session.contextUsage = { tokens: result.afterTokens, window: contextWindowSize.value }
      if (result.usage) mergeUsage(session, { ...result.usage, calls: 1 })
      session.updatedAt = Date.now()
      saveSessions(session.id)
      showSuccess(
        result.local
          ? t('上下文已在本地压缩：{p0} → {p1} tokens（保留最近 {p2} 条消息）', {
              p0: formatTokens(result.beforeTokens),
              p1: formatTokens(result.afterTokens),
              p2: result.keptCount
            })
          : t('上下文已压缩：{p0} → {p1} tokens（保留最近 {p2} 条消息）', {
              p0: formatTokens(result.beforeTokens),
              p1: formatTokens(result.afterTokens),
              p2: result.keptCount
            })
      )
    } catch (error) {
      if (!disposed) showError(t('上下文压缩失败：{p0}', { p0: error.message }))
    } finally {
      compressBusy.value = false
    }
  }

  async function sendMessage(e?: Event) {
    if (e && (e as KeyboardEvent).isComposing) return
    const text = inputText.value.trim()
    const files = attachments.value.slice()
    if (!text && files.length === 0) return
    if (loading.value) {
      if (!text || files.length > 0) {
        if (files.length > 0) showError(t('运行中暂不支持添加附件'))
        return
      }
      const queued = await steerMessage(text)
      if (queued) {
        inputText.value = ''
        clearDraft(currentSessionId.value)
        await nextTick()
        resizeInput()
        scrollToBottom()
      }
      return
    }
    if (!hasCurrentApiKey.value) {
      showError(t('请先在设置中配置 {p0} API Key', { p0: currentProvider.value?.name || t('当前服务商') }))
      return
    }
    if (!currentSessionId.value) createNewChat()

    const session = sessions.value.find((s) => s.id === currentSessionId.value)
    if (!session) return
    const providerForRun = selectedProvider.value
    const modelForRun = selectedModel.value
    const supportsThinkingForRun = modelSupportsThinking.value
    const thinkingModeForRun = thinkingMode.value
    const approvalForRun = approvalMode.value
    const messagesReady = await ensureSessionMessages(session)
    if (!messagesReady || session.messagesLoaded !== true) {
      if (!disposed) showError(t('会话消息加载失败，请重新打开会话'))
      return
    }
    if (disposed) return

    applyEditedMessage(session)
    if (editingMessageIndex) editingMessageIndex.value = null

    inputText.value = ''
    attachments.value = []
    clearDraft(session.id)
    await nextTick()
    if (disposed) return
    resizeInput()

    session.provider = providerForRun
    session.model = modelForRun
    session.unread = false
    session.messages.push({
      id: createMessageId(),
      role: 'user',
      content: text,
      attachments: files,
      createdAt: Date.now()
    })
    session.updatedAt = Date.now()
    updateSessionTitle(session.id, text || files[0]?.name || t('附件消息'))
    saveSessions(session.id)

    const requestId = `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    session.messages.push({
      id: createMessageId(),
      role: 'assistant',
      content: '',
      thinking: '',
      steps: [],
      notices: []
    })
    const assistantMessage = session.messages[session.messages.length - 1]
    assistantMessage.isStreaming = true
    assistantMessage.startedAt = Date.now()
    const run = createRunRecord(session, assistantMessage, requestId)
    beginRun(run, 'preparing', t('正在准备对话上下文'), assistantMessage.startedAt)
    scrollToBottom()
    // 先落盘助手占位，刷新/渲染层崩溃后恢复逻辑才能识别进行中的回答。
    void saveSessions(session.id)

    try {
      await maybeCompressContext(run)
      if (runs.get(requestId) !== run) return

      const history = session.messages.slice(0, -1)
      const startIndex = Math.min(Number(session.context?.upToIndex) || 0, history.length)
      const chatMessages = history.slice(startIndex).map(toApiMessage)
      const thinking = supportsThinkingForRun && thinkingModeForRun !== 'auto' ? thinkingModeForRun === 'on' : undefined
      const result = await chatStream(chatMessages, {
        provider: providerForRun,
        model: modelForRun,
        requestId,
        conversationId: session.id,
        // allowedTools 是工具名白名单（如子代理收窄）；审批授权键由主进程维护，不能混用
        toolsEnabled: approvalForRun !== 'chat',
        approvalPolicy: approvalForRun === 'chat' ? 'auto' : approvalForRun,
        thinking,
        workspacePath: session.workspace || '',
        contextSummary: session.context?.summary || '',
        taskContext: session.task
          ? { goal: session.task.goal || '', status: session.task.status || '', history: session.task.history || [] }
          : null
      })
      if (result && result.success === false && !result.cancelled) {
        throw new Error(result.error || t('请求失败'))
      }
    } catch (error) {
      failRun(run, error)
    }
  }

  async function continueRun(remainingSteps: any[] = []) {
    if (loading.value) return
    const steps = (Array.isArray(remainingSteps) ? remainingSteps : [])
      .map((item) => String(item || '').trim())
      .filter(Boolean)
    const text = steps.length
      ? `${t('继续执行未完成的步骤：')}\n${steps.map((item, index) => `${index + 1}. ${item}`).join('\n')}`
      : t('继续执行未完成的步骤')
    inputText.value = text
    await sendMessage()
  }

  // 流结束事件丢失或取消请求失败时，本地收尾停止状态与待审批项
  function settleStoppedLocally(requestId) {
    const run = runs.get(requestId)
    if (!run) return
    clearStopFallback(run)
    flushPendingChunks(run)
    cleanupRun(run)
    const { session, assistantMessage } = run
    if (assistantMessage) {
      assistantMessage.isStreaming = false
      finishMessageTiming(assistantMessage)
      finalizeContent(assistantMessage)
      if (!assistantMessage.stopped) {
        assistantMessage.stopped = true
        if (!assistantMessage.notices) assistantMessage.notices = []
        assistantMessage.notices.push({ text: t('已停止 · 可继续'), source: 'system' })
      }
    }
    for (const message of session.messages || []) {
      for (const approval of message.approvals || []) {
        if (approval.status === 'pending') approval.status = 'expired'
      }
    }
    session.updatedAt = Date.now()
    session.unread = currentSessionId.value !== session.id
    saveSessions(session.id)
    if (currentSessionId.value === session.id) followBottom()
  }

  async function steerMessage(text) {
    const requestId = currentRequestId.value
    const run = runs.get(requestId)
    const value = typeof text === 'string' ? text.trim() : ''
    if (!requestId || !run || !value) return false
    const result = await chatSteer(requestId, value)
    if (!(result === true || result?.ok)) {
      showError(t('补充指令发送失败，任务可能已结束'))
      return false
    }
    const session = run.session
    if (session) {
      const queuedMessage = {
        id: createMessageId(),
        role: 'user',
        content: value,
        steer: true,
        createdAt: Date.now()
      }
      const messages = Array.isArray(session.messages) ? session.messages : []
      const assistantIndex = messages.indexOf(run.assistantMessage)
      if (assistantIndex >= 0) messages.splice(assistantIndex, 0, queuedMessage)
      else messages.push(queuedMessage)
      session.updatedAt = Date.now()
      saveSessions(session.id)
    }
    return true
  }

  async function pauseResponse() {
    if (!currentRequestId.value) return
    const paused = await chatPauseStream(currentRequestId.value)
    if (!paused) {
      showError(t('暂停失败，任务可能已结束'))
      return
    }
    showSuccess(t('将在当前步骤完成后暂停'))
  }

  async function stopResponse() {
    if (!currentRequestId.value) return
    const requestId = currentRequestId.value
    const run = runs.get(requestId)
    const stopped = await cancelChatStream(requestId)
    if (!stopped) {
      settleStoppedLocally(requestId)
      return
    }
    // 取消成功但结束事件可能丢失：设置兜底定时器，事件到达时会清除
    if (!run || runs.get(requestId) !== run) return
    clearStopFallback(run)
    run.stopFallbackTimer = setTimeout(() => settleStoppedLocally(requestId), STOP_FALLBACK_MS)
  }

  onUnmounted(() => {
    disposed = true
    for (const run of runs.values()) {
      clearStopFallback(run)
      if (run.chunkTimer) {
        clearTimeout(run.chunkTimer)
        run.chunkTimer = null
      }
      for (const remove of run.cleanup || []) {
        try {
          if (typeof remove === 'function') remove()
        } catch {
          // 监听器已不可用
        }
      }
    }
    stopClock()
  })

  return {
    loading,
    sessionLoading,
    chatTab,
    traceFocusId,
    tracePanelKey,
    rollbackTarget,
    rollbackBusy,
    compressBusy,
    currentRequestId,
    runDeadline,
    runElapsedMs,
    runPhase,
    respondApproval,
    requestRollback,
    switchChatTab,
    openRunTrace,
    confirmRollback,
    resumePendingStream,
    compressNow,
    sendMessage,
    steerMessage,
    pauseResponse,
    continueRun,
    stopResponse
  }
}
