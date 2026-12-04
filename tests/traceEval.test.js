import { describe, expect, it } from 'vitest'
import { evaluateRunTrace } from '../src/shared/traceEval.js'

function makeTrace(overrides = {}) {
  return {
    id: 'run-1',
    startedAt: 1700000000000,
    endedAt: 1700000010000,
    durationMs: 10000,
    status: 'ended',
    termination: 'goal_reached',
    goal: '检查项目结构',
    meta: { provider: 'bailian', model: 'qwen-max' },
    plan: {
      goal: '检查项目结构',
      steps: [
        { text: '读取目录', state: 'done' },
        { text: '汇总结果', state: 'done' }
      ]
    },
    steps: [
      { index: 1, tool: 'file-ops', arguments: '{"action":"list"}', success: true, duration: 120 },
      { index: 2, tool: 'file-ops', arguments: '{"action":"read"}', success: true, duration: 80 }
    ],
    reflections: [],
    summary: { summary: '项目结构已检查完成' },
    usage: { prompt_tokens: 1200, completion_tokens: 300, total_tokens: 1500, calls: 3 },
    contentPreview: '项目结构已检查完成',
    ...overrides
  }
}

function checkOf(result, id) {
  return result.evaluation.checks.find((check) => check.id === id)
}

describe('运行轨迹评测', () => {
  it('对顺利完成的任务给出高分', () => {
    const result = evaluateRunTrace(makeTrace())
    expect(result.success).toBe(true)
    expect(result.evaluation.score).toBe(100)
    expect(result.evaluation.grade).toBe('A')
    expect(result.evaluation.metrics.steps).toEqual({
      total: 2,
      tools: 2,
      success: 2,
      failed: 0,
      denied: 0,
      failureRate: 0
    })
    expect(checkOf(result, 'termination').level).toBe('pass')
    expect(checkOf(result, 'plan').level).toBe('pass')
    expect(checkOf(result, 'output').level).toBe('pass')
  })

  it('对超时、失败、注入与重复调用给出低分', () => {
    const trace = makeTrace({
      termination: 'timeout',
      summary: null,
      contentPreview: '',
      plan: {
        goal: '检查项目结构',
        steps: [
          { text: '读取目录', state: 'done' },
          { text: '汇总结果', state: 'pending' }
        ]
      },
      steps: [
        { index: 1, tool: 'file-ops', arguments: '{"action":"read"}', success: false, duration: 5000 },
        { index: 2, tool: 'file-ops', arguments: '{"action":"read"}', success: false, duration: 5000 },
        {
          index: 3,
          tool: 'web-fetch',
          arguments: '{"url":"https://example.com"}',
          success: true,
          injectionSuspected: true
        },
        { index: 4, tool: 'file-ops', arguments: '{"action":"read"}', success: true },
        { index: 5, tool: 'file-ops', arguments: '{"action":"read"}', success: true }
      ]
    })
    const result = evaluateRunTrace(trace)
    expect(result.evaluation.score).toBeLessThan(40)
    expect(result.evaluation.grade).toBe('D')
    expect(checkOf(result, 'termination').level).toBe('warn')
    expect(checkOf(result, 'tools').level).toBe('error')
    expect(checkOf(result, 'injection').level).toBe('error')
    expect(checkOf(result, 'loop').level).toBe('warn')
    expect(result.evaluation.metrics.tools.repeated).toEqual([{ tool: 'file-ops', count: 4 }])
  })

  it('被拒绝的步骤不计入失败率', () => {
    const trace = makeTrace({
      termination: 'cancelled',
      summary: null,
      contentPreview: '',
      steps: [
        { index: 1, tool: 'shell', arguments: '{"command":"rm -rf build"}', success: false, denied: true },
        { index: 2, tool: 'file-ops', arguments: '{"action":"list"}', success: true }
      ],
      plan: null
    })
    const result = evaluateRunTrace(trace)
    expect(result.evaluation.metrics.steps.failed).toBe(0)
    expect(result.evaluation.metrics.steps.denied).toBe(1)
    expect(checkOf(result, 'approvals').level).toBe('info')
    expect(result.evaluation.score).toBe(85)
  })

  it('拒绝无效的轨迹数据', () => {
    expect(evaluateRunTrace(null).success).toBe(false)
    expect(evaluateRunTrace({ steps: 'bad' }).success).toBe(false)
  })
})
