import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  chat: vi.fn(),
  chatStream: vi.fn(),
  compressChatContext: vi.fn(),
  getConfig: vi.fn(),
  patchConfig: vi.fn(),
  createRunTrace: vi.fn(),
  createSnapshotStore: vi.fn(),
  createToolResultStore: vi.fn(),
  notify: vi.fn()
}))

vi.mock('electron', () => ({
  BrowserWindow: { fromWebContents: () => null, getAllWindows: () => [] },
  dialog: { showSaveDialog: vi.fn() }
}))

vi.mock('../../utils', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

vi.mock('../../services/config', () => ({
  getConfig: mocks.getConfig,
  patchConfig: mocks.patchConfig
}))

vi.mock('../../services/agent/chat', () => ({
  chat: mocks.chat,
  chatStream: mocks.chatStream,
  compressChatContext: mocks.compressChatContext
}))

vi.mock('../../services/sqlite/chatRepository', () => ({
  clearChatSessionMessages: vi.fn(),
  deleteChatSession: vi.fn(),
  importChatSessions: vi.fn(),
  loadChatMessagePage: vi.fn(),
  loadChatSessionMetaRows: vi.fn(),
  loadChatSessionSummaries: vi.fn(),
  searchChatMessages: vi.fn(),
  saveChatSession: vi.fn()
}))

vi.mock('../../services/agent/workspace', () => ({
  checkoutGitBranch: vi.fn(),
  createGitBranch: vi.fn(),
  getWorkspaceInfo: vi.fn(),
  listGitBranches: vi.fn(),
  openWorkspaceItem: vi.fn()
}))

vi.mock('../../services/agent/chatAttachments', () => ({
  sanitizeSessionAttachments: vi.fn((session) => session)
}))

vi.mock('../../services/agent/snapshots', () => ({
  createSnapshotStore: mocks.createSnapshotStore,
  restoreSnapshot: vi.fn()
}))

vi.mock('../../services/agent/toolResults', () => ({
  createToolResultStore: mocks.createToolResultStore,
  readToolResult: vi.fn()
}))

vi.mock('../../services/agent/runTrace', () => ({
  countRunTracesByWorkspace: vi.fn(),
  createRunTrace: mocks.createRunTrace,
  listRunTraces: vi.fn(),
  readRunTrace: vi.fn(),
  writeRunTraceFile: vi.fn()
}))

vi.mock('../../services/agent/traceEval', () => ({
  evaluateStoredRunTrace: vi.fn(),
  pickAndEvaluateRunTrace: vi.fn()
}))

vi.mock('../../services/notifications', () => ({ notify: mocks.notify }))
vi.mock('../../services/ai/localModels', () => ({ detectLocalModels: vi.fn() }))
vi.mock('../../services/automation/agentTasks', () => ({ startAgentTaskNow: vi.fn() }))
vi.mock('./common', () => ({ getDialogParentWindow: () => null }))

import { IPC_CHANNELS, IPC_EVENTS } from '../../../shared/ipc'
import { registerChatHandlers } from './chat'

const handlers = new Map<string, any>()
registerChatHandlers((channel: string, handler: any) => handlers.set(channel, handler))

const APPROVAL_TIMEOUT_MS = 120000

function config(overrides: any = {}) {
  return {
    ai: {
      agent: {
        tool_policy: 'all',
        tools: {},
        max_iterations: 10,
        timeout_min: 5,
        tool_grants: [],
        mcp_tool_grants: [],
        tool_allowlist: [],
        ...overrides.agent
      },
      tool_result: { max_kb: 24, run_kb: 160, retention_days: 7 },
      local: {}
    },
    extensions: { mcp_servers: [], disabled_skills: [], skill_overrides: {} },
    app: {}
  }
}

function createEvent() {
  const sent: any[] = []
  const event = {
    sender: {
      isDestroyed: () => false,
      send: vi.fn((channel: string, payload: any) => {
        sent.push({ channel, payload })
      })
    }
  }
  return { event, sent }
}

function sentPayload(sent: any[], channel: string) {
  return sent.find((item) => item.channel === channel)?.payload
}

async function waitForApprovalRequest(sent: any[]) {
  for (let index = 0; index < 100; index += 1) {
    const payload = sentPayload(sent, IPC_EVENTS.chatApprovalRequest)
    if (payload) return payload
    await Promise.resolve()
  }
  throw new Error('approval request was not sent')
}

function mcpApprovalRequest() {
  return {
    tool: 'mcp__fixture__echo',
    risk: 'destructive',
    key: 'mcp:fixture:echo',
    summary: '调用 MCP 工具 fixture/echo',
    arguments: { text: 'hi' },
    preview: null,
    allowRemember: true
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getConfig.mockReturnValue(config())
  mocks.patchConfig.mockResolvedValue(true)
  mocks.chatStream.mockResolvedValue({ success: true, content: 'done', termination: 'goal_reached', summary: {} })
  mocks.createRunTrace.mockReturnValue({
    id: 'trace-1',
    finish: vi.fn(async () => {}),
    addStep: vi.fn(),
    addReflection: vi.fn(),
    setPlan: vi.fn()
  })
  mocks.createSnapshotStore.mockReturnValue({ entries: () => [] })
  mocks.createToolResultStore.mockReturnValue({})
})

describe('聊天审批授权作用域', () => {
  it('remembers allow_session only within the current run, not the next run', async () => {
    const runOptions: any[] = []
    mocks.chatStream.mockImplementationOnce(async (_messages, options) => {
      runOptions.push(options)
      const decision = await options.requestApproval(mcpApprovalRequest())
      return {
        success: true,
        content: decision.approved ? 'approved' : 'denied',
        termination: 'goal_reached',
        summary: {}
      }
    })
    const first = createEvent()
    const pending = handlers.get(IPC_CHANNELS.chatStream)(first.event, [{ role: 'user', content: 'hi' }], {
      requestId: 'run-session-1'
    })
    const request = await waitForApprovalRequest(first.sent)
    const response = await handlers.get(IPC_CHANNELS.respondChatApproval)(first.event, request.approvalId, {
      decision: 'allow_session'
    })
    expect(response).toMatchObject({ ok: true, reason: 'allowed' })
    const result = await pending

    expect(result.content).toBe('approved')
    expect(runOptions[0].isToolAllowed('mcp:fixture:echo')).toBe(true)
    expect(sentPayload(first.sent, IPC_EVENTS.chatApprovalResolved)).toMatchObject({
      approvalId: request.approvalId,
      reason: 'allowed'
    })

    mocks.chatStream.mockImplementationOnce(async (_messages, options) => {
      runOptions.push(options)
      return { success: true, content: 'next', termination: 'goal_reached', summary: {} }
    })
    const second = createEvent()
    await handlers.get(IPC_CHANNELS.chatStream)(second.event, [{ role: 'user', content: 'again' }], {
      requestId: 'run-session-2'
    })
    expect(runOptions[1].isToolAllowed('mcp:fixture:echo')).toBe(false)
    expect(mocks.patchConfig).not.toHaveBeenCalled()
  })

  it('persists allow_always MCP grants and applies them to the next run', async () => {
    mocks.chatStream.mockImplementationOnce(async (_messages, options) => {
      const decision = await options.requestApproval(mcpApprovalRequest())
      return {
        success: true,
        content: decision.approved ? 'approved' : 'denied',
        termination: 'goal_reached',
        summary: {}
      }
    })
    const first = createEvent()
    const pending = handlers.get(IPC_CHANNELS.chatStream)(first.event, [{ role: 'user', content: 'hi' }], {
      requestId: 'run-always-1'
    })
    const request = await waitForApprovalRequest(first.sent)
    const response = await handlers.get(IPC_CHANNELS.respondChatApproval)(first.event, request.approvalId, {
      decision: 'allow_always'
    })
    expect(response).toMatchObject({ ok: true, reason: 'allowed' })
    expect((await pending).content).toBe('approved')
    expect(mocks.patchConfig).toHaveBeenCalledWith({
      ai: { agent: { mcp_tool_grants: ['mcp:fixture:echo'] } }
    })

    mocks.getConfig.mockReturnValue(config({ agent: { mcp_tool_grants: ['mcp:fixture:echo'] } }))
    let nextOptions: any
    mocks.chatStream.mockImplementationOnce(async (_messages, options) => {
      nextOptions = options
      return { success: true, content: 'next', termination: 'goal_reached', summary: {} }
    })
    const second = createEvent()
    await handlers.get(IPC_CHANNELS.chatStream)(second.event, [{ role: 'user', content: 'again' }], {
      requestId: 'run-always-2'
    })
    expect(nextOptions.isToolAllowed('mcp:fixture:echo')).toBe(true)
  })

  it('resolves approval timeout as a timeout denial', async () => {
    vi.useFakeTimers()
    try {
      let seenDecision: any
      mocks.chatStream.mockImplementationOnce(async (_messages, options) => {
        seenDecision = await options.requestApproval(mcpApprovalRequest())
        return {
          success: true,
          content: seenDecision.approved ? 'approved' : 'denied',
          termination: 'goal_reached',
          summary: {}
        }
      })
      const current = createEvent()
      const pending = handlers.get(IPC_CHANNELS.chatStream)(current.event, [{ role: 'user', content: 'hi' }], {
        requestId: 'run-timeout'
      })
      const request = await waitForApprovalRequest(current.sent)
      await vi.advanceTimersByTimeAsync(APPROVAL_TIMEOUT_MS)
      const result = await pending

      expect(seenDecision).toEqual({ approved: false, reason: 'timeout' })
      expect(result.content).toBe('denied')
      expect(sentPayload(current.sent, IPC_EVENTS.chatApprovalResolved)).toMatchObject({
        approvalId: request.approvalId,
        reason: 'timeout'
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('settles pending approvals as cancelled when the run is stopped', async () => {
    let seenDecision: any
    mocks.chatStream.mockImplementationOnce(async (_messages, options) => {
      seenDecision = await options.requestApproval(mcpApprovalRequest())
      return {
        success: false,
        cancelled: true,
        content: '',
        termination: 'cancelled',
        summary: {}
      }
    })
    const current = createEvent()
    const pending = handlers.get(IPC_CHANNELS.chatStream)(current.event, [{ role: 'user', content: 'hi' }], {
      requestId: 'run-cancel'
    })
    const request = await waitForApprovalRequest(current.sent)
    expect(await handlers.get(IPC_CHANNELS.cancelChatStream)(current.event, 'run-cancel')).toBe(true)
    await pending

    expect(seenDecision).toEqual({ approved: false, reason: 'cancelled' })
    expect(sentPayload(current.sent, IPC_EVENTS.chatApprovalResolved)).toMatchObject({
      approvalId: request.approvalId,
      reason: 'cancelled'
    })
  })

  it('coalesces consecutive content chunks and flushes before other events', async () => {
    mocks.chatStream.mockImplementationOnce(async (_messages, _options, onChunk) => {
      onChunk({ kind: 'content', text: 'a' })
      onChunk({ kind: 'content', text: 'b' })
      onChunk({ kind: 'status', text: 'step' })
      onChunk({ kind: 'content', text: 'c' })
      onChunk({ kind: 'content', text: 'd' })
      return { success: true, content: 'abcd', termination: 'goal_reached', summary: {} }
    })
    const current = createEvent()
    const result = await handlers.get(IPC_CHANNELS.chatStream)(current.event, [{ role: 'user', content: 'hi' }], {
      requestId: 'run-coalesce'
    })
    expect(result.success).toBe(true)
    const chunks = current.sent
      .filter((item) => item.channel === IPC_EVENTS.chatStreamChunk)
      .map((item) => ({ kind: item.payload.kind, text: item.payload.text }))
    expect(chunks).toEqual([
      { kind: 'content', text: 'ab' },
      { kind: 'status', text: 'step' },
      { kind: 'content', text: 'cd' }
    ])
  })
})
