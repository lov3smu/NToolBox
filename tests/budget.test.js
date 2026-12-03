import { describe, expect, it } from 'vitest'
import { collectRemainingSteps, computeIterationBudget } from '../src/main/services/agent/budget.js'

function steps(count) {
  return Array.from({ length: count }, (_, index) => `步骤 ${index + 1}`)
}

describe('computeIterationBudget', () => {
  it('无计划时使用配置上限', () => {
    expect(computeIterationBudget(null, 20)).toBe(20)
    expect(computeIterationBudget({ steps: [] }, 20)).toBe(20)
  })

  it('计划步骤按每步 1 轮并保留收尾余量', () => {
    expect(computeIterationBudget({ steps: steps(12) }, 30)).toBe(21)
  })

  it('复杂任务至少保留配置上限的 70%，步数少也有重试空间', () => {
    expect(computeIterationBudget({ steps: steps(1) }, 20)).toBe(14)
    expect(computeIterationBudget({ steps: steps(2) }, 20)).toBe(14)
    expect(computeIterationBudget({ steps: steps(8) }, 20)).toBe(14)
    expect(computeIterationBudget({ steps: steps(16) }, 20)).toBe(20)
  })

  it('不超过配置上限，也不低于最小预算', () => {
    expect(computeIterationBudget({ steps: steps(12) }, 10)).toBe(10)
    expect(computeIterationBudget({ steps: steps(1) }, 20)).toBe(14)
    expect(computeIterationBudget({ steps: steps(1) }, 3)).toBe(3)
  })

  it('配置值非法时回退到 20', () => {
    expect(computeIterationBudget({ steps: steps(1) }, undefined)).toBe(14)
    expect(computeIterationBudget({ steps: steps(12) }, 0)).toBe(16)
    expect(computeIterationBudget({ steps: steps(12) }, Number.NaN)).toBe(16)
  })
})

describe('collectRemainingSteps', () => {
  it('只收集未完成步骤的文本', () => {
    const plan = {
      steps: [
        { text: '连接数据库', state: 'done' },
        { text: '查询表结构', state: 'pending' },
        { text: '导出结果', state: 'failed' },
        { text: '  ', state: 'pending' }
      ]
    }
    expect(collectRemainingSteps(plan)).toEqual(['查询表结构', '导出结果'])
  })

  it('无计划时返回空数组', () => {
    expect(collectRemainingSteps(null)).toEqual([])
    expect(collectRemainingSteps({ steps: 'x' })).toEqual([])
  })
})
