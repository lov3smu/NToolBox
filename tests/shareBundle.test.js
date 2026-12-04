import { describe, expect, it } from 'vitest'
import {
  SHARE_BUNDLE_FORMAT,
  SHARE_BUNDLE_VERSION,
  buildShareBundle,
  countShareBundle,
  normalizeShareBundle,
  shareBundleFileName
} from '../src/shared/shareBundle.js'

const recipe = {
  id: 'recipe-1',
  name: '清理粘贴内容',
  steps: [{ type: 'text', operation: 'trim-lines' }],
  createdAt: 1,
  updatedAt: 2
}

const sqlTemplate = {
  id: 'tpl_1',
  name: '查询用户',
  description: '',
  engine: 'mysql',
  operateType: 'PUBLISH',
  body: 'SELECT * FROM users WHERE id = {{id}};',
  tags: ['用户'],
  status: 'published',
  version: 1,
  createdAt: 1,
  updatedAt: 2
}

const emailTemplate = {
  id: 'tpl_mail_1',
  name: '周报',
  subject: '本周进展',
  format: 'text',
  body: '详见附件',
  to: ['team@example.com'],
  cc: []
}

describe('shareBundle', () => {
  it('builds a portable bundle without local-only fields', () => {
    const bundle = buildShareBundle({
      recipes: [recipe, { name: '', steps: [] }],
      sqlTemplates: [sqlTemplate],
      emailTemplates: [emailTemplate],
      knowledge: [
        { id: 'k1', type: 'directory', path: ' /docs ', label: '文档', enabled: true, addedAt: 5 },
        { type: 'link', path: '/skip' },
        { type: 'file', path: '' }
      ]
    })
    expect(bundle.format).toBe(SHARE_BUNDLE_FORMAT)
    expect(bundle.version).toBe(SHARE_BUNDLE_VERSION)
    expect(bundle.recipes).toHaveLength(1)
    expect(bundle.recipes[0]).toEqual({ id: 'recipe-1', name: '清理粘贴内容', steps: recipe.steps })
    expect(bundle.sqlTemplates[0].name).toBe('查询用户')
    expect(bundle.sqlTemplates[0]).not.toHaveProperty('usageCount')
    expect(bundle.emailTemplates[0].to).toEqual(['team@example.com'])
    expect(bundle.knowledge).toEqual([{ type: 'directory', label: '文档', path: '/docs' }])
    expect(countShareBundle(bundle)).toEqual({ recipes: 1, sqlTemplates: 1, emailTemplates: 1, knowledge: 1 })
  })

  it('normalizes imported bundles and rejects foreign files', () => {
    const bundle = buildShareBundle({ recipes: [recipe], knowledge: [] })
    const parsed = normalizeShareBundle(JSON.parse(JSON.stringify(bundle)))
    expect(parsed.ok).toBe(true)
    expect(parsed.bundle.recipes).toHaveLength(1)

    expect(normalizeShareBundle(null).ok).toBe(false)
    expect(normalizeShareBundle({ format: 'other', version: 1 }).ok).toBe(false)
    expect(normalizeShareBundle({ format: SHARE_BUNDLE_FORMAT, version: SHARE_BUNDLE_VERSION }).ok).toBe(true)
    const future = normalizeShareBundle({ format: SHARE_BUNDLE_FORMAT, version: SHARE_BUNDLE_VERSION + 1 })
    expect(future.ok).toBe(false)
    expect(future.error).toContain('版本过高')
  })

  it('defaults missing sections to empty arrays', () => {
    const parsed = normalizeShareBundle({
      format: SHARE_BUNDLE_FORMAT,
      version: 1,
      recipes: 'nope',
      sqlTemplates: null
    })
    expect(parsed.ok).toBe(true)
    expect(countShareBundle(parsed.bundle)).toEqual({
      recipes: 0,
      sqlTemplates: 0,
      emailTemplates: 0,
      knowledge: 0
    })
  })

  it('generates a dated file name', () => {
    expect(shareBundleFileName(new Date(2026, 11, 4))).toBe('ntoolbox-team-20261204.json')
  })
})
