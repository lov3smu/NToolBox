import { t } from '@/i18n'

import { nextTick, onUnmounted, ref } from 'vue'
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
  refreshWorkspaceInfo,
  refreshRunStats,
  resizeInput,
  showSuccess,
  showError,
  toggleContextPanel,
  chatVisible
}) {
  const loading = ref(false)
  const chatTab = ref('chat')
  const traceFocusId = ref('')
  const tracePanelKey = ref(0)
  const rollbackTarget = ref(null)
  const rollbackBusy = ref(false)
  const compressBusy = ref(false)
  const currentRequestId = ref('')
  const runDeadline = ref(null)
  const runElapsedMs = ref(0)
  let removeChunkListener = null
  let removeEndListener = null
  let removeApprovalListener = null
  let removeResolvedListener = null
  let pendingChunks: any[] = []
  let chunkTimer = null
  let runClockTimer = null
  let runClockBase = 0
  let stopFallbackTimer = null

  function clearStopFallback() {
    if (stopFallbackTimer) clearTimeout(stopFallbackTimer)
    stopFallbackTimer = null
  }

  function clearPendingChunks() {
    if (chunkTimer) clearTimeout(chunkTimer)
    chunkTimer = null
    pendingChunks = []
  }

  function startRunClock(startedAt = Date.now()) {
    stopRunClock()
    runClockBase = startedAt
    runElapsedMs.value = Math.max(0, Date.now() - startedAt)
    runClockTimer = setInterval(() => {
      runElapsedMs.value = Math.max(0, Date.now() - runClockBase)
    }, 1000)
  }

  function stopRunClock() {
    if (runClockTimer) clearInterval(runClockTimer)
    runClockTimer = null
  }

  function flushPendingChunks() {
    if (chunkTimer) {
      clearTimeout(chunkTimer)
      chunkTimer = null
    }
    if (!pendingChunks.length) return
    const batch = pendingChunks
    pendingChunks = []
    for (const item of batch) handleStreamChunk(item.message, item.payload, item.sessionId)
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

  function handleStreamChunk(message, payload, sessionId) {
    if (!payload) return
    const event = typeof payload === 'string' ? { kind: 'content', text: payload } : payload

    if (event.kind === 'thinking') {
      message.nativeThinking = (message.nativeThinking || '') + (event.text || '')
      applyStreamingContent(message)
    } else if (event.kind === 'content') {
      message.rawContent = (message.rawContent || '') + (event.text || '')
      applyStreamingContent(message)
    } else if (event.kind === 'tool_start') {
      if (!message.steps) message.steps = []
      message.steps.push({
        id: event.id || `${Date.now()}-${message.steps.length}`,
        name: event.name || t('工具'),
        arguments: event.arguments || '',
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
      runDeadline.value = {
        elapsedMs: Number(event.elapsedMs) || 0,
        timeoutMs: Number(event.timeoutMs) || 0
      }
    }
    if (!sessionId || currentSessionId.value === sessionId) scrollToBottom()
  }

  async function respondApproval(approval, decision) {
    if (!approval || approval.status !== 'pending') return
    const statusByDecision = { deny: 'denied', allow_always: 'always', allow_session: 'session', allow_once: 'allowed' }
    approval.status = statusByDecision[decision] || 'allowed'
    // MCP 的「总是允许」由主进程落盘；本会话允许（含 MCP）与内置工具的总是允许写入会话白名单
    const remembersInSession =
      decision === 'allow_session' || (decision === 'allow_always' && !String(approval.key || '').startsWith('mcp:'))
    if (remembersInSession && approval.key) {
      const session = sessions.value.find((item) =>
        (item.messages || []).some((message) => (message.approvals || []).includes(approval))
      )
      if (session) {
        const allowlist = new Set(Array.isArray(session.toolAllowlist) ? session.toolAllowlist : [])
        allowlist.add(approval.key)
        session.toolAllowlist = [...allowlist]
        saveSessions(session.id)
      }
    }
    const result = await respondChatApproval(approval.approvalId, { decision })
    if (!(result === true || result?.ok)) approval.status = 'expired'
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

  function attachStreamListeners(session, assistantMessage, requestId) {
    if (removeChunkListener) removeChunkListener()
    if (removeEndListener) removeEndListener()
    if (removeApprovalListener) removeApprovalListener()
    if (removeResolvedListener) removeResolvedListener()
    clearStopFallback()
    clearPendingChunks()

    // 流式分片按帧间隔批量合并，避免每个 token 触发整棵消息列表重渲染
    removeChunkListener = onChatStreamChunk((payload) => {
      if (!payload || payload.requestId !== requestId) return
      pendingChunks.push({ payload, message: assistantMessage, sessionId: session.id })
      if (!chunkTimer) chunkTimer = setTimeout(flushPendingChunks, 48)
    })

    removeApprovalListener = onChatApprovalRequest((payload) => {
      if (!payload || payload.requestId !== requestId) return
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
      if (currentSessionId.value === session.id) scrollToBottom()
    })

    removeResolvedListener = onChatApprovalResolved((payload) => {
      if (!payload || payload.requestId !== requestId) return
      const approval = (assistantMessage.approvals || []).find((item) => item.approvalId === payload.approvalId)
      if (!approval || approval.status !== 'pending') return
      if (payload.reason === 'timeout') approval.status = 'expired_timeout'
      else if (payload.reason === 'cancelled') approval.status = 'expired_cancel'
      else if (payload.reason === 'denied') approval.status = 'denied'
      else if (payload.reason === 'allowed') approval.status = 'allowed'
    })

    removeEndListener = onChatStreamEnd((result) => {
      if (!result || result.requestId !== requestId) return
      clearStopFallback()
      flushPendingChunks()
      currentRequestId.value = ''
      loading.value = false
      assistantMessage.isStreaming = false
      const visible =
        currentSessionId.value === session.id && chatVisible?.value !== false && document.visibilityState === 'visible'
      session.unread = !visible
      stopRunClock()
      finishMessageTiming(assistantMessage)
      finalizeContent(assistantMessage)
      if (removeApprovalListener) {
        removeApprovalListener()
        removeApprovalListener = null
      }
      if (removeResolvedListener) {
        removeResolvedListener()
        removeResolvedListener = null
      }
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
      persistPendingStream(null)
      saveSessions(session.id)
      if (session.workspace) refreshWorkspaceInfo()
      refreshRunStats()
      if (currentSessionId.value === session.id) scrollToBottom()
    })
  }

  async function resumePendingStream() {
    if (!pendingStream.value) return
    const { requestId, sessionId } = pendingStream.value
    const session = sessions.value.find((s) => s.id === sessionId)
    if (!session) {
      persistPendingStream(null)
      return
    }
    await ensureSessionMessages(session)
    const assistantMessage = session.messages?.[session.messages.length - 1]
    if (assistantMessage?.role !== 'assistant' || !assistantMessage.isStreaming) {
      persistPendingStream(null)
      return
    }

    if (typeof assistantMessage.rawContent !== 'string') assistantMessage.rawContent = assistantMessage.content || ''
    if (typeof assistantMessage.nativeThinking !== 'string') {
      assistantMessage.nativeThinking = assistantMessage.thinking || ''
    }

    currentRequestId.value = requestId
    if (currentSessionId.value === session.id) loading.value = true
    runDeadline.value = null
    startRunClock(Number(assistantMessage.startedAt) || Date.now())
    attachStreamListeners(session, assistantMessage, requestId)

    const active = await isChatStreamActive(requestId)
    if (active || currentRequestId.value !== requestId) return

    currentRequestId.value = ''
    loading.value = false
    stopRunClock()
    markStreamInterrupted(assistantMessage)
    persistPendingStream(null)
    saveSessions(session.id)
    if (currentSessionId.value === session.id) scrollToBottom()
  }

  async function maybeCompressContext(session, assistantMessage, requestId) {
    const window = contextWindowSize.value
    const used = Number(session.contextUsage?.tokens) || 0
    const keepRecent = compressKeepRecent.value
    if (!used || used < window * compressThreshold.value) return

    const history = session.messages.slice(0, -1)
    const upToIndex = Number(session.context?.upToIndex) || 0
    if (history.length - upToIndex <= keepRecent + 2) return

    assistantMessage.contextNote = t('上下文较长，正在压缩历史…')
    if (currentSessionId.value === session.id) scrollToBottom()

    try {
      const result = await compressChatContext(history.slice(upToIndex).map(toApiMessage), {
        provider: session.provider || selectedProvider.value,
        model: session.model || selectedModel.value,
        contextSummary: session.context?.summary || '',
        keepRecent
      })

      if (currentRequestId.value !== requestId) return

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
        assistantMessage.contextNote = t('上下文已压缩：{p0} → {p1} tokens（保留最近 {p2} 条消息）', {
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
      if (currentRequestId.value === requestId) {
        assistantMessage.contextNote = t('上下文压缩失败：{p0}，本轮继续使用完整历史', { p0: error.message })
      }
    }
    if (currentSessionId.value === session.id) scrollToBottom()
  }

  async function compressNow() {
    const session = currentSession.value
    if (!session || loading.value || compressBusy.value) return
    if (!(await ensureSessionMessages(session))) return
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
        t('上下文已压缩：{p0} → {p1} tokens（保留最近 {p2} 条消息）', {
          p0: formatTokens(result.beforeTokens),
          p1: formatTokens(result.afterTokens),
          p2: result.keptCount
        })
      )
    } catch (error) {
      showError(t('上下文压缩失败：{p0}', { p0: error.message }))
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
    if (!(await ensureSessionMessages(session))) {
      showError(t('会话消息加载失败，请重新打开会话'))
      return
    }

    applyEditedMessage(session)
    if (editingMessageIndex) editingMessageIndex.value = null

    inputText.value = ''
    attachments.value = []
    clearDraft(session.id)
    await nextTick()
    resizeInput()

    session.provider = selectedProvider.value
    session.model = selectedModel.value
    session.unread = false
    session.messages.push({
      id: createMessageId(),
      role: 'user',
      content: text,
      attachments: files,
      createdAt: Date.now()
    })
    session.updatedAt = Date.now()
    updateSessionTitle(currentSessionId.value, text || files[0]?.name || t('附件消息'))
    saveSessions(session.id)

    const requestId = `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    currentRequestId.value = requestId
    loading.value = true
    scrollToBottom()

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
    runDeadline.value = null
    startRunClock(assistantMessage.startedAt)

    persistPendingStream({ requestId, sessionId: session.id })
    attachStreamListeners(session, assistantMessage, requestId)

    try {
      await maybeCompressContext(session, assistantMessage, requestId)
      if (currentRequestId.value !== requestId) {
        assistantMessage.isStreaming = false
        assistantMessage.stopped = true
        finishMessageTiming(assistantMessage)
        delete assistantMessage.contextNote
        finalizeContent(assistantMessage)
        persistPendingStream(null)
        saveSessions(session.id)
        return
      }

      const history = session.messages.slice(0, -1)
      const startIndex = Math.min(Number(session.context?.upToIndex) || 0, history.length)
      const chatMessages = history.slice(startIndex).map(toApiMessage)
      const thinking =
        modelSupportsThinking.value && thinkingMode.value !== 'auto' ? thinkingMode.value === 'on' : undefined
      const result = await chatStream(chatMessages, {
        provider: selectedProvider.value,
        model: selectedModel.value,
        requestId,
        conversationId: session.id,
        toolsEnabled: approvalMode.value !== 'chat',
        approvalPolicy: approvalMode.value === 'chat' ? 'auto' : approvalMode.value,
        allowedTools: Array.isArray(session.toolAllowlist) ? session.toolAllowlist.slice() : [],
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
      currentRequestId.value = ''
      loading.value = false
      stopRunClock()
      assistantMessage.isStreaming = false
      session.unread = currentSessionId.value !== session.id
      finishMessageTiming(assistantMessage)
      assistantMessage.content = t('请求失败: {p0}', { p0: error.message })
      persistPendingStream(null)
      saveSessions(session.id)
      scrollToBottom()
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
    if (currentRequestId.value !== requestId) return
    clearStopFallback()
    flushPendingChunks()
    currentRequestId.value = ''
    loading.value = false
    stopRunClock()
    const sessionId = pendingStream.value?.sessionId || currentSession.value?.id
    const session = sessions.value.find((item) => item.id === sessionId) || currentSession.value
    const messages = session?.messages || []
    const assistantMessage = [...messages]
      .reverse()
      .find((message) => message.role === 'assistant' && message.isStreaming)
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
    for (const message of messages) {
      for (const approval of message.approvals || []) {
        if (approval.status === 'pending') approval.status = 'expired'
      }
    }
    persistPendingStream(null)
    if (session) {
      session.updatedAt = Date.now()
      session.unread = currentSessionId.value !== session.id
      saveSessions(session.id)
    }
    if (currentSessionId.value === session?.id) scrollToBottom()
  }

  async function steerMessage(text) {
    const requestId = currentRequestId.value
    const value = typeof text === 'string' ? text.trim() : ''
    if (!requestId || !value) return false
    const result = await chatSteer(requestId, value)
    if (!(result === true || result?.ok)) {
      showError(t('补充指令发送失败，任务可能已结束'))
      return false
    }
    const sessionId = pendingStream.value?.sessionId || currentSessionId.value
    const session = sessions.value.find((item) => item.id === sessionId)
    if (session) {
      session.messages.push({
        id: createMessageId(),
        role: 'user',
        content: value,
        steer: true,
        createdAt: Date.now()
      })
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
    const stopped = await cancelChatStream(requestId)
    if (!stopped) {
      settleStoppedLocally(requestId)
      return
    }
    // 取消成功但结束事件可能丢失：设置兜底定时器，事件到达时会清除
    clearStopFallback()
    stopFallbackTimer = setTimeout(() => settleStoppedLocally(requestId), STOP_FALLBACK_MS)
  }

  onUnmounted(() => {
    clearStopFallback()
    clearPendingChunks()
    stopRunClock()
    if (removeChunkListener) removeChunkListener()
    if (removeEndListener) removeEndListener()
    if (removeApprovalListener) removeApprovalListener()
    if (removeResolvedListener) removeResolvedListener()
  })

  return {
    loading,
    chatTab,
    traceFocusId,
    tracePanelKey,
    rollbackTarget,
    rollbackBusy,
    compressBusy,
    currentRequestId,
    runDeadline,
    runElapsedMs,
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
