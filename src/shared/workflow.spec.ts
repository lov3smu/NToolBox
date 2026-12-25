import { describe, expect, it } from 'vitest'
import {
  createWorkflowNode,
  evaluateWorkflowCondition,
  evaluateWorkflowWhen,
  normalizeWorkflow,
  normalizeWorkflowNode,
  renderWorkflowTemplate,
  topologicalWorkflowOrder,
  validateWorkflow,
  WORKFLOW_TEMPLATES
} from './workflow'

function workflowWith(nodes, extra = {}) {
  return normalizeWorkflow({ name: '测试流', nodes, ...extra })
}

describe('workflow model', () => {
  it('normalizes nodes with defaults and clamps limits', () => {
    const node = normalizeWorkflowNode(
      {
        id: 'bad id!',
        type: 'unknown',
        dependsOn: ['a', 'a', 'self'],
        retries: 99,
        timeoutSec: 0,
        config: { prompt: '  hi  ' }
      },
      2
    )
    expect(node.id).toBe('node-3')
    expect(node.type).toBe('ai')
    expect(node.dependsOn).toEqual(['a', 'self'])
    expect(node.retries).toBe(3)
    expect(node.timeoutSec).toBe(1)
    expect(node.config.prompt).toBe('hi')

    const http = normalizeWorkflowNode({ id: 'req', type: 'http', config: { method: 'patch' } })
    expect(http.config).toMatchObject({ method: 'PATCH', url: '', headersText: '', body: '' })
    const agent = normalizeWorkflowNode({ id: 'run', type: 'agent', config: { approvalPolicy: 'auto' } })
    expect(agent.timeoutSec).toBe(180)
    expect(agent.config).toMatchObject({ approvalPolicy: 'auto', maxIterations: 6 })
    const condition = normalizeWorkflowNode({ id: 'check', type: 'condition', config: { operator: 'nope' } })
    expect(condition.config.operator).toBe('not-empty')
  })

  it('removes self references from normalized dependsOn', () => {
    const node = normalizeWorkflowNode({ id: 'a', dependsOn: ['b', 'a'] })
    expect(node.dependsOn).toEqual(['b'])
  })

  it('validates required fields, references, configs and cycles', () => {
    expect(validateWorkflow(normalizeWorkflow({})).ok).toBe(false)
    expect(validateWorkflow(workflowWith([])).error).toContain('至少需要一个节点')
    expect(validateWorkflow(workflowWith([{ id: 'a', type: 'ai', config: {} }])).error).toContain('缺少提示词')
    expect(
      validateWorkflow(
        workflowWith([
          { id: 'a', type: 'ai', config: { prompt: 'x' } },
          { id: 'a', type: 'ai', config: { prompt: 'y' } }
        ])
      ).error
    ).toContain('重复')
    expect(
      validateWorkflow(workflowWith([{ id: 'a', type: 'ai', dependsOn: ['missing'], config: { prompt: 'x' } }])).error
    ).toContain('不存在的节点')
    expect(validateWorkflow(workflowWith([{ id: 'a', type: 'http', config: { url: 'ftp://x' } }])).error).toContain(
      'http/https'
    )
    expect(
      validateWorkflow(workflowWith([{ id: 'a', type: 'condition', config: { operator: 'regex', value: '[' } }])).error
    ).toContain('正则')
    expect(
      validateWorkflow(
        workflowWith([
          { id: 'a', type: 'condition', dependsOn: ['b'], config: { operator: 'not-empty' } },
          { id: 'b', type: 'condition', dependsOn: ['a'], config: { operator: 'not-empty' } }
        ])
      ).error
    ).toContain('循环')
    expect(
      validateWorkflow(
        workflowWith([
          { id: 'a', type: 'ai', config: { prompt: 'x' } },
          { id: 'b', type: 'condition', when: { nodeId: 'missing' }, config: { operator: 'contains', value: 'x' } }
        ])
      ).error
    ).toContain('条件引用')
  })

  it('orders nodes topologically and rejects unknown dependencies', () => {
    const nodes = [
      { id: 'c', dependsOn: ['b'] },
      { id: 'a', dependsOn: [] },
      { id: 'b', dependsOn: ['a'] }
    ]
    const order = topologicalWorkflowOrder(nodes)
    expect(order.indexOf('a')).toBeLessThan(order.indexOf('b'))
    expect(order.indexOf('b')).toBeLessThan(order.indexOf('c'))
    expect(topologicalWorkflowOrder([{ id: 'a', dependsOn: ['x'] }])).toBeNull()
  })

  it('renders template variables and drops unknown values', () => {
    const rendered = renderWorkflowTemplate('{{input}}|{{prev}}|{{node.a}}|{{result.b}}|{{unknown}}', {
      input: 'hello',
      prev: 'prev',
      nodes: { a: 'A' },
      results: { b: { output: 'B' } }
    })
    expect(rendered).toBe('hello|prev|A|B|')
    expect(renderWorkflowTemplate('{{ workflowInput }}', { input: 'wf' })).toBe('wf')
  })

  it('evaluates condition operators defensively', () => {
    expect(evaluateWorkflowCondition('contains', 'urgent issue', 'urgent')).toBe(true)
    expect(evaluateWorkflowCondition('not-contains', 'normal', 'urgent')).toBe(true)
    expect(evaluateWorkflowCondition('equals', ' urgent ', 'urgent')).toBe(true)
    expect(evaluateWorkflowCondition('not-equals', 'a', 'b')).toBe(true)
    expect(evaluateWorkflowCondition('empty', '   ')).toBe(true)
    expect(evaluateWorkflowCondition('not-empty', 'x')).toBe(true)
    expect(evaluateWorkflowCondition('regex', 'order-123', '^order-\\d+$')).toBe(true)
    expect(evaluateWorkflowCondition('regex', 'x', '[')).toBe(false)
    expect(evaluateWorkflowCondition('mystery', 'x')).toBe(false)
    expect(evaluateWorkflowWhen(null, {})).toBe(true)
    expect(evaluateWorkflowWhen({ nodeId: 'a', equals: 'true' }, { a: { output: 'true' } })).toBe(true)
    expect(evaluateWorkflowWhen({ nodeId: 'a', equals: 'true' }, { a: { output: 'false' } })).toBe(false)
    expect(evaluateWorkflowWhen({ nodeId: 'a', notEquals: 'x' }, { a: { output: 'y' } })).toBe(true)
    expect(evaluateWorkflowWhen({ nodeId: 'a' }, {})).toBe(false)
  })

  it('ships valid runnable templates', () => {
    expect(WORKFLOW_TEMPLATES.length).toBeGreaterThanOrEqual(3)
    for (const template of WORKFLOW_TEMPLATES) {
      const workflow = normalizeWorkflow(template.workflow)
      const validation = validateWorkflow(workflow)
      expect(validation, template.id).toMatchObject({ ok: true })
    }
    expect(createWorkflowNode('condition', 0).id).toBe('node-1')
  })
})
