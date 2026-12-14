import { describe, expect, it, vi } from 'vitest'
import { normalizeWorkflow } from '../../../shared/workflow'
import { effectiveDependencies, runWorkflowDag } from './engine'

function makeWorkflow(nodes, extra = {}) {
  return normalizeWorkflow({ name: '测试流', enabled: true, nodes, ...extra })
}

describe('workflow DAG engine', () => {
  it('runs dependent nodes in order and renders outputs into later inputs', async () => {
    const workflow = makeWorkflow([
      { id: 'first', type: 'ai', config: { prompt: 'a' } },
      {
        id: 'second',
        type: 'ai',
        dependsOn: ['first'],
        inputTemplate: 'prev={{prev}} node={{node.first}}',
        config: { prompt: 'b' }
      }
    ])
    const seen: any[] = []
    const outcome = await runWorkflowDag({
      workflow,
      input: 'start',
      runNode: async ({ node, input }) => {
        seen.push({ id: node.id, input })
        return { output: node.id === 'first' ? 'one' : `two:${input}` }
      }
    })

    expect(outcome.status).toBe('success')
    expect(seen).toEqual([
      { id: 'first', input: 'start' },
      { id: 'second', input: 'prev=one node=one' }
    ])
    expect(outcome.results.first.status).toBe('success')
    expect(outcome.results.second.output).toBe('two:prev=one node=one')
  })

  it('retries failed nodes and records attempts', async () => {
    const workflow = makeWorkflow([{ id: 'flaky', type: 'ai', retries: 2, config: { prompt: 'a' } }])
    let attempts = 0
    const outcome = await runWorkflowDag({
      workflow,
      runNode: async () => {
        attempts += 1
        if (attempts < 3) throw new Error('temporary')
        return { output: 'ok' }
      }
    })

    expect(outcome.status).toBe('success')
    expect(attempts).toBe(3)
    expect(outcome.results.flaky.attempts).toBe(3)
    expect(outcome.results.flaky.output).toBe('ok')
  })

  it('marks dependents skipped when a dependency fails', async () => {
    const workflow = makeWorkflow([
      { id: 'first', type: 'ai', config: { prompt: 'a' } },
      { id: 'second', type: 'ai', dependsOn: ['first'], config: { prompt: 'b' } }
    ])
    const runNode = vi.fn(async () => ({ success: false, error: 'boom' }))
    const outcome = await runWorkflowDag({ workflow, runNode })

    expect(outcome.status).toBe('error')
    expect(outcome.error).toContain('boom')
    expect(runNode).toHaveBeenCalledTimes(1)
    expect(outcome.results.second.status).toBe('skipped')
    expect(outcome.results.second.error).toContain('依赖节点')
  })

  it('skips nodes when their when condition is not met', async () => {
    const workflow = makeWorkflow([
      { id: 'check', type: 'condition', config: { operator: 'contains', value: 'urgent' } },
      {
        id: 'advice',
        type: 'ai',
        dependsOn: ['check'],
        when: { nodeId: 'check', equals: 'true' },
        config: { prompt: 'advise' }
      }
    ])
    const runNode = vi.fn(async ({ node }) => ({ output: node.id === 'check' ? 'false' : 'run' }))
    const outcome = await runWorkflowDag({ workflow, input: 'normal', runNode })

    expect(outcome.status).toBe('success')
    expect(runNode).toHaveBeenCalledTimes(1)
    expect(outcome.results.advice.status).toBe('skipped')
    expect(outcome.results.advice.error).toContain('执行条件')
    expect(effectiveDependencies(workflow.nodes[1]).sort()).toEqual(['check'])
  })

  it('times out slow nodes and stops remaining work on cancellation', async () => {
    const slow = makeWorkflow([{ id: 'slow', type: 'ai', timeoutSec: 1, config: { prompt: 'a' } }])
    const timedOut = await runWorkflowDag({
      workflow: slow,
      runNode: () => new Promise(() => {})
    })
    expect(timedOut.status).toBe('error')
    expect(timedOut.results.slow.status).toBe('error')
    expect(timedOut.results.slow.error).toContain('超时')

    const cancelWorkflow = makeWorkflow([
      { id: 'a', type: 'ai', config: { prompt: 'a' } },
      { id: 'b', type: 'ai', dependsOn: ['a'], config: { prompt: 'b' } }
    ])
    let cancelled = false
    const runNode = vi.fn(async () => {
      cancelled = true
      return { output: 'done' }
    })
    const cancelOutcome = await runWorkflowDag({
      workflow: cancelWorkflow,
      runNode,
      shouldStop: () => cancelled
    })
    expect(cancelOutcome.status).toBe('cancelled')
    expect(runNode).toHaveBeenCalledTimes(1)
    expect(cancelOutcome.results.b.status).toBe('skipped')
  })

  it('respects the concurrency limit', async () => {
    const nodes = Array.from({ length: 4 }, (_, index) => ({
      id: `n${index + 1}`,
      type: 'ai',
      config: { prompt: `p${index}` }
    }))
    const workflow = makeWorkflow(nodes)
    let active = 0
    let peak = 0
    const outcomes: string[] = []
    const outcome = await runWorkflowDag({
      workflow,
      concurrency: 2,
      runNode: async ({ node }) => {
        active += 1
        peak = Math.max(peak, active)
        await new Promise((resolve) => setTimeout(resolve, 15))
        active -= 1
        outcomes.push(node.id)
        return { output: node.id }
      }
    })

    expect(outcome.status).toBe('success')
    expect(peak).toBeLessThanOrEqual(2)
    expect(outcomes.sort()).toEqual(['n1', 'n2', 'n3', 'n4'])
  })

  it('serializes non-string outputs and validates workflows', async () => {
    const workflow = makeWorkflow([
      { id: 'json', type: 'ai', config: { prompt: 'a' } },
      { id: 'fail', type: 'ai', dependsOn: ['json'], config: { prompt: 'b' } }
    ])
    const outcome = await runWorkflowDag({
      workflow,
      runNode: async ({ node }) => {
        if (node.id === 'fail') throw new Error('bad')
        return { output: { ok: true } }
      }
    })
    expect(outcome.results.json.output).toBe('{"ok":true}')
    expect(outcome.results.fail.status).toBe('error')
    const invalid = await runWorkflowDag({ workflow: { name: '', nodes: [] }, runNode: async () => ({}) })
    expect(invalid.status).toBe('error')
  })
})
