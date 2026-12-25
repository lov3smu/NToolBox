import { describe, expect, it, vi } from 'vitest'

vi.mock('../../utils/index', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

vi.mock('../config', () => ({
  getConfig: () => ({
    ai: {
      local: {},
      agent: { tool_policy: 'all' }
    }
  })
}))

vi.mock('../extensions/skills', () => ({
  initSkills: vi.fn(async () => {}),
  getSkillsManager: () => ({
    getToolDefinitions: () => [],
    getSkill: () => undefined,
    executeSkill: vi.fn()
  })
}))

import { requestToolApproval } from './chatTools'
import { isMcpToolExecutionGranted } from '../extensions/skills/mcpExecution'

const MCP_TOOL = 'mcp__fixture__echo'

function mcpDecision(runtimeOverrides: any = {}, decision: any = { approved: true }) {
  const requestApproval = vi.fn(async () => decision)
  const runtime = { approvalPolicy: 'all', requestApproval, ...runtimeOverrides }
  return { runtime, requestApproval }
}

describe('MCP 审批到执行层信号', () => {
  it('grants the approved MCP tool and nothing else', async () => {
    const { runtime, requestApproval } = mcpDecision()
    const decision = await requestToolApproval(MCP_TOOL, { text: 'hi' }, runtime)

    expect(decision.approved).toBe(true)
    expect(requestApproval).toHaveBeenCalledTimes(1)
    expect(requestApproval.mock.calls[0][0]).toMatchObject({
      tool: MCP_TOOL,
      risk: 'destructive',
      key: 'mcp:fixture:echo'
    })
    expect(isMcpToolExecutionGranted(runtime, MCP_TOOL)).toBe(true)
    expect(isMcpToolExecutionGranted(runtime, 'mcp__fixture__send')).toBe(false)
  })

  it('does not grant when the user denies', async () => {
    const { runtime, requestApproval } = mcpDecision({}, { approved: false, reason: 'denied' })
    const decision = await requestToolApproval(MCP_TOOL, { text: 'hi' }, runtime)

    expect(decision.approved).toBe(false)
    expect(requestApproval).toHaveBeenCalledTimes(1)
    expect(isMcpToolExecutionGranted(runtime, MCP_TOOL)).toBe(false)
  })

  it('does not grant when approval times out', async () => {
    const { runtime } = mcpDecision({}, { approved: false, reason: 'timeout' })
    const decision = await requestToolApproval(MCP_TOOL, { text: 'hi' }, runtime)

    expect(decision.approved).toBe(false)
    expect(decision.error).toContain('审批超时')
    expect(isMcpToolExecutionGranted(runtime, MCP_TOOL)).toBe(false)
  })

  it('requires approval for MCP tools under high-risk', async () => {
    const { runtime, requestApproval } = mcpDecision(
      { approvalPolicy: 'high-risk' },
      { approved: false, reason: 'denied' }
    )
    const decision = await requestToolApproval(MCP_TOOL, { text: 'hi' }, runtime)

    expect(requestApproval).toHaveBeenCalledTimes(1)
    expect(decision.approved).toBe(false)
    expect(isMcpToolExecutionGranted(runtime, MCP_TOOL)).toBe(false)
  })

  it('grants MCP tools without prompting under explicit auto policy', async () => {
    const runtime: any = { approvalPolicy: 'auto', requestApproval: vi.fn() }
    const decision = await requestToolApproval(MCP_TOOL, { text: 'hi' }, runtime)

    expect(decision.approved).toBe(true)
    expect(runtime.requestApproval).not.toHaveBeenCalled()
    expect(isMcpToolExecutionGranted(runtime, MCP_TOOL)).toBe(true)
  })

  it('grants MCP tools when an existing grant matches the key', async () => {
    const runtime: any = {
      approvalPolicy: 'all',
      isToolAllowed: vi.fn(() => true),
      requestApproval: vi.fn()
    }
    const decision = await requestToolApproval(MCP_TOOL, { text: 'hi' }, runtime)

    expect(runtime.isToolAllowed).toHaveBeenCalledWith('mcp:fixture:echo')
    expect(decision).toMatchObject({ approved: true, remembered: true })
    expect(runtime.requestApproval).not.toHaveBeenCalled()
    expect(isMcpToolExecutionGranted(runtime, MCP_TOOL)).toBe(true)
  })

  it('runs run-command without prompting under explicit auto policy', async () => {
    const runtime: any = { approvalPolicy: 'auto', requestApproval: vi.fn() }
    const decision = await requestToolApproval('run-command', { command: 'npm', args: ['test'] }, runtime)

    expect(decision.approved).toBe(true)
    expect(runtime.requestApproval).not.toHaveBeenCalled()
  })

  it('keeps per-call approval for run-command outside auto policy even with a matching grant', async () => {
    const runtime: any = {
      approvalPolicy: 'all',
      isToolAllowed: vi.fn(() => true),
      requestApproval: vi.fn(async () => ({ approved: true }))
    }
    const decision = await requestToolApproval('run-command', { command: 'npm', args: ['test'] }, runtime)

    expect(decision.approved).toBe(true)
    expect(runtime.isToolAllowed).not.toHaveBeenCalled()
    expect(runtime.requestApproval).toHaveBeenCalledTimes(1)
    expect(runtime.requestApproval.mock.calls[0][0]).toMatchObject({ tool: 'run-command', allowRemember: false })
  })

  it('does not grant when no approval channel is available', async () => {
    const runtime: any = { approvalPolicy: 'all' }
    const decision = await requestToolApproval(MCP_TOOL, { text: 'hi' }, runtime)

    expect(decision.approved).toBe(false)
    expect(decision.error).toContain('缺少审批通道')
    expect(isMcpToolExecutionGranted(runtime, MCP_TOOL)).toBe(false)
  })

  it('does not grant MCP execution for a non-MCP tool approval', async () => {
    const { runtime } = mcpDecision()
    const decision = await requestToolApproval('file-ops', { action: 'write', path: 'a.md' }, runtime)

    expect(decision.approved).toBe(true)
    expect(isMcpToolExecutionGranted(runtime, MCP_TOOL)).toBe(false)
  })
})
