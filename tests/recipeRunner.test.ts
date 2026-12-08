import { beforeEach, describe, expect, it, vi } from 'vitest'

const runOneShotAi = vi.fn()

vi.mock('../src/main/services/ai/inline.js', () => ({
  runOneShotAi: (...args) => runOneShotAi(...args)
}))

const { runRecipeWithAi } = await import('../src/main/services/ai/recipeRunner')

describe('AI Recipe 执行器', () => {
  beforeEach(() => {
    runOneShotAi.mockReset()
  })

  it('按顺序执行编码步骤与 AI 步骤', async () => {
    runOneShotAi.mockResolvedValue({ success: true, content: 'AI 结果' })
    const result: any = await runRecipeWithAi(
      [
        { type: 'codec', mode: 'base64', direction: 'encode' },
        { type: 'ai', prompt: '总结输入内容' }
      ],
      '你好'
    )
    expect(result.ok).toBe(true)
    expect(result.value).toBe('AI 结果')
    expect(result.steps.map((step) => step.ok)).toEqual([true, true])
    expect(runOneShotAi).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: [
          { role: 'system', content: '总结输入内容' },
          { role: 'user', content: Buffer.from('你好', 'utf8').toString('base64') }
        ],
        maxTokens: 4096
      })
    )
  })

  it('缺少输入或提示词时拒绝执行', async () => {
    const emptyInput = await runRecipeWithAi([{ type: 'ai', prompt: '总结' }], '   ')
    expect(emptyInput).toMatchObject({ ok: false, error: 'empty-ai-input', stepIndex: 0 })
    expect(runOneShotAi).not.toHaveBeenCalled()

    const emptyPrompt = await runRecipeWithAi([{ type: 'ai', prompt: '' }], '内容')
    expect(emptyPrompt).toMatchObject({ ok: false, error: 'empty-ai-prompt', stepIndex: 0 })
  })

  it('透传 AI 失败信息', async () => {
    runOneShotAi.mockResolvedValue({ success: false, error: '模型不可用' })
    const result: any = await runRecipeWithAi([{ type: 'ai', prompt: '总结' }], '内容')
    expect(result).toMatchObject({
      ok: false,
      error: 'ai-failed',
      errorText: '模型不可用',
      stepIndex: 0
    })
  })

  it('拒绝空步骤列表', async () => {
    const result: any = await runRecipeWithAi([], '内容')
    expect(result.ok).toBe(false)
    expect(result.error).toBe('unsupported-step')
  })
})
