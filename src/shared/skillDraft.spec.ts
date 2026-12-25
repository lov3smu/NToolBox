import { describe, expect, it } from 'vitest'
import { parseSkillDraftJson, validateSkillDraft } from './skillDraft'

const baseDraft = () => ({
  name: 'json-pretty',
  version: '1.0.0',
  description: '格式化并压缩 JSON 文本',
  author: 'AI 生成',
  category: 'code',
  tags: ['json', 'format'],
  icon: 'code',
  parameters: {
    type: 'object',
    properties: {
      text: { type: 'string', description: 'JSON 文本' },
      indent: { type: 'integer', minimum: 0, maximum: 8, default: 2 }
    },
    required: ['text'],
    additionalProperties: false
  },
  examples: [{ input: { text: '{"a":1}', indent: 2 }, output: '{\n  "a": 1\n}' }],
  handler: 'export default async function handler(params) { return { success: true, content: String(params.text) } }'
})

describe('parseSkillDraftJson', () => {
  it('解析纯 JSON、代码块包裹与嵌入 JSON', () => {
    expect(parseSkillDraftJson('{"name":"a"}')).toEqual({ ok: true, value: { name: 'a' } })
    expect(parseSkillDraftJson('```json\n{"name":"b"}\n```')).toEqual({ ok: true, value: { name: 'b' } })
    expect(parseSkillDraftJson('说明文字 {"name":"c"} 结尾')).toEqual({ ok: true, value: { name: 'c' } })
  })

  it('拒绝空内容与非法 JSON', () => {
    expect(parseSkillDraftJson('   ').ok).toBe(false)
    expect(parseSkillDraftJson('not json').ok).toBe(false)
  })
})

describe('validateSkillDraft', () => {
  it('生成合法的 handler 技能清单', () => {
    const result = validateSkillDraft(baseDraft())
    expect(result.ok).toBe(true)
    expect(result.errors).toEqual([])
    expect(result.kind).toBe('handler')
    expect(result.definition).toMatchObject({
      name: 'json-pretty',
      version: '1.0.0',
      handler: 'handler.js',
      parameters: { type: 'object', required: ['text'], additionalProperties: false }
    })
    expect(result.definition?.promptTemplate).toBeUndefined()
    expect(result.handlerSource).toContain('export default')
    expect(result.promptContent).toBe('')
  })

  it('支持 prompt 模板并补齐默认字段', () => {
    const raw = baseDraft()
    delete raw.version
    delete raw.author
    delete raw.category
    delete raw.icon
    delete raw.tags
    delete raw.parameters
    raw.examples = [{ input: {}, output: '结果' }]
    raw.handler = ''
    raw.prompt = '请处理：${text}'
    const result = validateSkillDraft({ ...raw, prompt: '请翻译：{{text}}' })
    expect(result.ok).toBe(true)
    expect(result.kind).toBe('prompt')
    expect(result.definition).toMatchObject({
      version: '1.0.0',
      author: 'AI 生成',
      category: 'general',
      icon: 'default',
      tags: [],
      promptTemplate: 'prompt.txt'
    })
    expect(result.definition?.handler).toBeUndefined()
    expect(result.promptContent).toBe('请翻译：{{text}}')
  })

  it('校验基础字段与示例约束', () => {
    const badName = validateSkillDraft({ ...baseDraft(), name: 'Bad_Name' })
    expect(badName.ok).toBe(false)
    expect(badName.errors.join('\n')).toContain('name')

    const badVersion = validateSkillDraft({ ...baseDraft(), version: '1.0' })
    expect(badVersion.ok).toBe(false)
    expect(badVersion.errors.join('\n')).toContain('version')

    const badCategory = validateSkillDraft({ ...baseDraft(), category: 'productivity' })
    expect(badCategory.ok).toBe(false)
    expect(badCategory.errors.join('\n')).toContain('category')

    const badDescription = validateSkillDraft({ ...baseDraft(), description: '短' })
    expect(badDescription.ok).toBe(false)

    const badExamples = validateSkillDraft({ ...baseDraft(), examples: [] })
    expect(badExamples.ok).toBe(false)
    expect(badExamples.errors.join('\n')).toContain('examples')

    const badOutput = validateSkillDraft({ ...baseDraft(), examples: [{ input: {}, output: '' }] })
    expect(badOutput.ok).toBe(false)

    const badType = validateSkillDraft({ ...baseDraft(), prompt: 1, handler: '' })
    expect(badType.ok).toBe(false)
  })

  it('拒绝不安全的参数 schema 与 required/default 冲突', () => {
    const draft = baseDraft()
    draft.parameters.properties = {
      text: { type: 'string', pattern: 'x' },
      __proto__: { type: 'string' }
    } as any
    const badField = validateSkillDraft(draft)
    expect(badField.ok).toBe(false)
    expect(badField.errors.join('\n')).toContain('不支持的字段')

    const badRequired = validateSkillDraft({
      ...baseDraft(),
      parameters: {
        type: 'object',
        properties: { text: { type: 'string', default: 'x' } },
        required: ['text', 'missing']
      }
    })
    expect(badRequired.ok).toBe(false)
    expect(badRequired.errors.join('\n')).toContain('不能同时设置 default')
    expect(badRequired.errors.join('\n')).toContain('引用了不存在的属性')

    const badBounds = validateSkillDraft({
      ...baseDraft(),
      parameters: {
        type: 'object',
        properties: {
          count: { type: 'integer', minimum: 5, maximum: 2, default: 3 },
          mode: { type: 'string', enum: ['a', 'b'], default: 'c' }
        }
      }
    })
    expect(badBounds.ok).toBe(false)
    expect(badBounds.errors.join('\n')).toContain('minimum 不能大于 maximum')
    expect(badBounds.errors.join('\n')).toContain('default 必须是 enum 中的取值')
  })

  it('拒绝含本地依赖或缺少默认导出的 handler', () => {
    const relative = validateSkillDraft({
      ...baseDraft(),
      handler: "import x from './helper.js'\nexport default async function handler() { return x }"
    })
    expect(relative.ok).toBe(false)
    expect(relative.errors.join('\n')).toContain('自包含')

    const requireCall = validateSkillDraft({
      ...baseDraft(),
      handler: "const x = require('fs')\nexport default async function handler() { return { success: true } }"
    })
    expect(requireCall.ok).toBe(false)

    const noExport = validateSkillDraft({
      ...baseDraft(),
      handler: 'async function handler() { return { success: true, content: "" } }'
    })
    expect(noExport.ok).toBe(false)
    expect(noExport.errors.join('\n')).toContain('export default')

    const both = validateSkillDraft({ ...baseDraft(), prompt: '额外的提示词' })
    expect(both.ok).toBe(true)
    expect(both.warnings.join('\n')).toContain('优先使用 handler')
    expect(both.promptContent).toBe('')
  })
})
