import { describe, expect, it } from 'vitest'
import { tokenizeKeyword } from '../src/shared/keywordMatch.js'
import {
  SQL_TEMPLATE_LIMITS,
  SQL_TEMPLATE_SIMILARITY_THRESHOLD,
  buildSqlTemplateExport,
  extractJsonObject,
  fillSqlTemplate,
  matchSqlTemplateKeyword,
  normalizeSqlTemplate,
  normalizeSqlTemplateImport,
  normalizeSqlTemplateTags,
  parseSqlTemplateDraft,
  sqlTemplateHash,
  sqlTemplateSimilarity,
  stripSqlScriptScaffold,
  validateSqlTemplate,
  validateSqlTemplateBody
} from '../src/shared/sqlTemplates.js'

const baseTemplate = {
  name: '冻结用户',
  description: '把指定用户状态改为冻结',
  engine: 'mysql',
  operateType: 'PUBLISH',
  body: 'UPDATE t_user SET status = 0 WHERE id = {{用户ID}};',
  tags: ['用户']
}

describe('sql template hash and similarity', () => {
  it('ignores case, whitespace and comments when hashing', () => {
    const a = sqlTemplateHash('UPDATE t_user\n  SET status = 0 WHERE id = 1;')
    const b = sqlTemplateHash('-- touch user\nupdate   t_user set status = 0 where id = 1;')
    expect(a).toBe(b)
    expect(a).toMatch(/^[0-9a-f]{8}$/)
  })

  it('keeps quoted literals significant when hashing', () => {
    expect(sqlTemplateHash("UPDATE t SET name = 'a'")).not.toBe(sqlTemplateHash("UPDATE t SET name = 'b'"))
  })

  it('scores identical bodies at 1 and unrelated bodies low', () => {
    expect(sqlTemplateSimilarity('SELECT * FROM a', 'SELECT * FROM a')).toBe(1)
    expect(sqlTemplateSimilarity('SELECT * FROM a', 'DROP TABLE b')).toBeLessThan(SQL_TEMPLATE_SIMILARITY_THRESHOLD)
  })

  it('scores near-identical long bodies above the dedupe threshold', () => {
    const columns = Array.from({ length: 24 }, (unused, index) => `col_${index}`).join(', ')
    const similarity = sqlTemplateSimilarity(
      `UPDATE t_big SET ${columns} WHERE id = 1;`,
      `UPDATE t_big SET ${columns} WHERE id = 2;`
    )
    expect(similarity).toBeGreaterThanOrEqual(SQL_TEMPLATE_SIMILARITY_THRESHOLD)
  })
})

describe('sql template keyword matching', () => {
  const sms = {
    name: '短信消息模板',
    description: '新增短信消息配置及对应短信模板内容',
    body: 'INSERT INTO message_config (...) VALUES (..., {{短信内容}});',
    tags: ['短信', '消息配置']
  }

  it('matches literal substrings across name, description, body and tags', () => {
    expect(matchSqlTemplateKeyword(sms, '短信消息')).toBe(true)
    expect(matchSqlTemplateKeyword(sms, '消息配置')).toBe(true)
    expect(matchSqlTemplateKeyword(sms, 'message_config')).toBe(true)
  })

  it('falls back to CJK bigrams when word order differs', () => {
    expect(matchSqlTemplateKeyword(sms, '短消息')).toBe(true)
    expect(matchSqlTemplateKeyword(sms, '短消息模板')).toBe(true)
  })

  it('rejects unrelated keywords and matches empty ones', () => {
    expect(matchSqlTemplateKeyword(sms, '')).toBe(true)
    expect(matchSqlTemplateKeyword(sms, '订单导出')).toBe(false)
    expect(matchSqlTemplateKeyword(sms, '短信推送')).toBe(false)
    expect(matchSqlTemplateKeyword(null, '短信')).toBe(false)
    expect(matchSqlTemplateKeyword(sms, null)).toBe(true)
  })
})

describe('keyword tokenization', () => {
  it('splits keywords into CJK and latin tokens', () => {
    expect(tokenizeKeyword('短信 消息 message_config')).toEqual(['短信', '消息', 'message_config'])
    expect(tokenizeKeyword('  ')).toEqual([])
    expect(tokenizeKeyword(null)).toEqual([])
  })
})

describe('sql template tag normalization', () => {
  it('splits string tags on common separators and removes duplicates', () => {
    expect(normalizeSqlTemplateTags('短信, 短消息、通知 短信')).toEqual(['短信', '短消息', '通知'])
  })

  it('keeps arrays, caps the count and trims long tags', () => {
    const tags = normalizeSqlTemplateTags(Array.from({ length: 12 }, (unused, index) => `标签${index}`))
    expect(tags).toHaveLength(SQL_TEMPLATE_LIMITS.tags)
    expect(normalizeSqlTemplateTags(['x'.repeat(40)])[0]).toHaveLength(SQL_TEMPLATE_LIMITS.tag)
    expect(normalizeSqlTemplateTags(['a', 'a', 'b'])).toEqual(['a', 'b'])
    expect(normalizeSqlTemplateTags(undefined)).toEqual([])
  })

  it('normalizes template tags from strings as well as arrays', () => {
    const template = normalizeSqlTemplate({ name: 't', body: 'SELECT 1', tags: '短信，短消息 通知' })
    expect(template.tags).toEqual(['短信', '短消息', '通知'])
  })
})

describe('stripSqlScriptScaffold', () => {
  it('drops headers, transactions and history inserts', () => {
    const raw = [
      '-- Script Usage: run in prod',
      'USE demo;',
      'SET @author = "jk";',
      'BEGIN;',
      'UPDATE t_user SET status = 0 WHERE id = 1;',
      'INSERT INTO t_script_history (name) VALUES ("x");',
      'COMMIT;'
    ].join('\n')
    expect(stripSqlScriptScaffold(raw)).toBe('UPDATE t_user SET status = 0 WHERE id = 1;')
  })

  it('keeps multiline history inserts out until the terminating semicolon', () => {
    const raw = ['UPDATE t SET a = 1;', 'INSERT INTO t_script_history (name)', 'VALUES', '("x");', 'SELECT 1;'].join(
      '\n'
    )
    expect(stripSqlScriptScaffold(raw)).toBe('UPDATE t SET a = 1;\nSELECT 1;')
  })
})

describe('validateSqlTemplateBody', () => {
  it('rejects empty and scaffolded bodies', () => {
    expect(validateSqlTemplateBody('   ').ok).toBe(false)
    expect(validateSqlTemplateBody('USE demo;\nSELECT 1;').ok).toBe(false)
  })

  it('enforces read-only statements for QUERY templates', () => {
    expect(validateSqlTemplateBody('SELECT id FROM t_user WHERE id = {{ 用户ID }}', 'QUERY').ok).toBe(true)
    expect(validateSqlTemplateBody('UPDATE t_user SET status = 0', 'QUERY').ok).toBe(false)
    expect(validateSqlTemplateBody('INSERT INTO t_log VALUES (1)', 'QUERY').ok).toBe(false)
  })

  it('ignores write keywords inside strings and comments', () => {
    expect(validateSqlTemplateBody("SELECT 'DELETE FROM t' AS note -- UPDATE t", 'QUERY').ok).toBe(true)
  })
})

describe('normalizeSqlTemplate', () => {
  it('derives variables from placeholders and clamps limits', () => {
    const template = normalizeSqlTemplate({
      ...baseTemplate,
      name: 'x'.repeat(200),
      tags: ['a', 'b', '', '   ', 'c', 'd', 'e', 'f', 'g', 'h', 'i']
    })
    expect(template.name).toHaveLength(SQL_TEMPLATE_LIMITS.name)
    expect(template.variables).toEqual(['用户ID'])
    expect(template.tags).toHaveLength(SQL_TEMPLATE_LIMITS.tags)
    expect(template.status).toBe('draft')
    expect(template.engine).toBe('mysql')
    expect(template.hash).toBe(sqlTemplateHash(baseTemplate.body))
    expect(template.history).toEqual([])
  })

  it('falls back to safe defaults for unknown enums and keeps valid history', () => {
    const template = normalizeSqlTemplate({
      ...baseTemplate,
      engine: 'oracle',
      operateType: 'DELETE',
      status: 'weird',
      version: 0,
      history: Array.from({ length: 9 }, (unused, index) => ({
        version: index + 1,
        body: `SELECT ${index}`,
        updatedAt: index
      }))
    })
    expect(template.engine).toBe('any')
    expect(template.operateType).toBe('PUBLISH')
    expect(template.status).toBe('draft')
    expect(template.version).toBe(1)
    expect(template.history).toHaveLength(SQL_TEMPLATE_LIMITS.history)
    expect(template.history.at(-1).body).toBe('SELECT 8')
  })

  it('rejects non-object payloads', () => {
    expect(normalizeSqlTemplate(null)).toBe(null)
    expect(normalizeSqlTemplate('nope')).toBe(null)
  })
})

describe('validateSqlTemplate', () => {
  it('accepts a well-formed template', () => {
    const template = normalizeSqlTemplate(baseTemplate)
    expect(validateSqlTemplate(template)).toEqual({ ok: true, errors: [] })
  })

  it('rejects missing names and mismatched variables', () => {
    const template = normalizeSqlTemplate({ ...baseTemplate, name: '' })
    expect(validateSqlTemplate(template).errors).toContain('模板名称不能为空')

    const mismatched = { ...normalizeSqlTemplate(baseTemplate), variables: ['其他'] }
    expect(validateSqlTemplate(mismatched).errors).toContain('模板变量与内容占位符不一致')
  })
})

describe('fillSqlTemplate', () => {
  it('fills provided values and reports the rest as missing', () => {
    const template = normalizeSqlTemplate({
      ...baseTemplate,
      body: 'UPDATE t_user SET status = {{状态}} WHERE id = {{用户ID}};'
    })
    const filled = fillSqlTemplate(template, { 用户ID: '42', 状态: '   ' })
    expect(filled.sql).toContain('{{状态}}')
    expect(filled.sql).toContain('42')
    expect(filled.missing).toEqual(['状态'])
    expect(filled.unresolved).toEqual(['状态'])
  })

  it('coerces numeric values and keeps unknown keys unused', () => {
    const template = normalizeSqlTemplate({ ...baseTemplate, body: 'SELECT * FROM t WHERE id = {{用户ID}}' })
    const filled = fillSqlTemplate(template, { 用户ID: 42, 多余: 'x' })
    expect(filled.sql).toContain('42')
    expect(filled.missing).toEqual([])
  })
})

describe('draft parsing', () => {
  it('extracts fenced JSON objects', () => {
    expect(extractJsonObject('```json\n{"name":"a"}\n```')).toBe('{"name":"a"}')
    expect(extractJsonObject('prefix {"name":"a"} suffix')).toBe('{"name":"a"}')
    expect(extractJsonObject('no json')).toBe('')
  })

  it('parses a valid draft and forces draft status', () => {
    const result = parseSqlTemplateDraft('```json\n' + JSON.stringify({ ...baseTemplate, status: 'active' }) + '\n```')
    expect(result.ok).toBe(true)
    expect(result.template.status).toBe('draft')
    expect(result.template.variables).toEqual(['用户ID'])
  })

  it('rejects invalid JSON and invalid templates', () => {
    expect(parseSqlTemplateDraft('not json').ok).toBe(false)
    expect(parseSqlTemplateDraft('{"name":"缺少正文"}').ok).toBe(false)
  })
})

describe('export and import', () => {
  it('exports portable fields only', () => {
    const template = normalizeSqlTemplate({ ...baseTemplate, id: 'tpl_a', version: 3 })
    const bundle = buildSqlTemplateExport([template])
    expect(bundle.ntbSqlTemplates).toBe(1)
    expect(bundle.templates).toHaveLength(1)
    expect(Object.keys(bundle.templates[0]).sort()).toEqual(
      [
        'body',
        'createdAt',
        'description',
        'engine',
        'id',
        'name',
        'operateType',
        'status',
        'tags',
        'updatedAt',
        'version'
      ].sort()
    )
  })

  it('rejects payloads without a template list', () => {
    expect(normalizeSqlTemplateImport({}).ok).toBe(false)
    expect(normalizeSqlTemplateImport(null).ok).toBe(false)
  })

  it('normalizes imported templates to draft and reports invalid items', () => {
    const result = normalizeSqlTemplateImport({
      templates: [baseTemplate, { name: '坏的', body: '', engine: 'mysql', operateType: 'PUBLISH' }]
    })
    expect(result.ok).toBe(true)
    expect(result.templates).toHaveLength(1)
    expect(result.templates[0].status).toBe('draft')
    expect(result.templates[0].source.kind).toBe('import')
    expect(result.invalid).toHaveLength(1)
    expect(result.invalid[0].name).toBe('坏的')
  })
})
