import { describe, expect, it } from 'vitest'
import toolbox from '../src/main/skills/builtin/toolbox/handler'
import { matchSqlTemplateKeyword } from '../src/shared/sqlTemplates'

describe('toolbox skill', () => {
  it('encodes and decodes text with codec modes', async () => {
    const encoded = await toolbox({ action: 'codec', mode: 'base64', text: '你好' })
    expect(encoded.success).toBe(true)
    expect(encoded.content).toBe('5L2g5aW9')
    expect(
      await toolbox({ action: 'codec', mode: 'base64', direction: 'decode', text: encoded.content })
    ).toMatchObject({
      success: true,
      content: '你好'
    })
  })

  it('rejects unknown codec modes and oversize input', async () => {
    expect((await toolbox({ action: 'codec', mode: 'rot13', text: 'x' })).success).toBe(false)
    expect((await toolbox({ action: 'codec', mode: 'base64', text: 'x'.repeat(200001) })).success).toBe(false)
  })

  it('applies text transformations', async () => {
    const result: any = await toolbox({ action: 'text', operation: 'sort-lines', text: 'b\na\nb' })
    expect(result.success).toBe(true)
    expect(result.content).toBe('a\nb\nb')
    expect((await toolbox({ action: 'text', operation: 'unknown', text: 'x' })).success).toBe(false)
  })

  it('tests regular expressions and reports matches', async () => {
    const result: any = await toolbox({ action: 'regex', pattern: '\\d+', text: '订单 42 与 7' })
    expect(result.success).toBe(true)
    expect(result.content).toContain('命中 2 处')
    expect(result.content).toContain('"42"')
    expect((await toolbox({ action: 'regex', pattern: '(', text: 'x' })).success).toBe(false)
  })

  it('diffs two texts with stats and prefixes', async () => {
    const result: any = await toolbox({ action: 'diff', left: 'a\nb', right: 'a\nc' })
    expect(result.success).toBe(true)
    expect(result.content).toContain('新增 1 行，删除 1 行')
    expect(result.content).toContain('- b')
    expect(result.content).toContain('+ c')
  })

  it('lists and reads builtin templates', async () => {
    const list = await toolbox({ action: 'template', query: '周报' })
    expect(list.success).toBe(true)
    expect(list.content).toContain('weekly-report')
    const detail = await toolbox({ action: 'template', template_id: 'weekly-report' })
    expect(detail.success).toBe(true)
    expect(detail.content).toContain('本周工作')
    expect((await toolbox({ action: 'template', template_id: 'missing' })).success).toBe(false)
  })

  it('searches and reads team SQL templates through the runtime context', async () => {
    const teamTemplates = [
      {
        id: 'tpl_sms',
        name: '短信消息模板',
        description: '新增短信消息配置及对应短信模板内容',
        body: 'INSERT INTO t_message ... {{短信内容}}',
        tags: ['短信', '消息配置'],
        variables: ['短信内容', '业务类型'],
        status: 'active',
        version: 1,
        operateType: 'PUBLISH',
        engine: 'mysql'
      }
    ]
    const context = {
      sqlTemplatesList: async ({ query } = {}) =>
        teamTemplates.filter((template) => matchSqlTemplateKeyword(template, query))
    }

    const list = await toolbox({ action: 'template', query: '短消息' }, context)
    expect(list.success).toBe(true)
    expect(list.content).toContain('共 1 个模板（团队 SQL 1 · 内置 0）')
    expect(list.content).toContain('[团队 SQL 模板]')
    expect(list.content).toContain('短信消息模板（tpl_sms）')

    const detail = await toolbox({ action: 'template', template_id: 'tpl_sms' }, context)
    expect(detail.success).toBe(true)
    expect(detail.content).toContain('{{短信内容}}')
    expect(detail.metadata).toMatchObject({ templateId: 'tpl_sms', source: 'team-sql' })
  })

  it('rejects unsupported actions', async () => {
    expect((await toolbox({ action: 'shell' })).success).toBe(false)
  })
})
