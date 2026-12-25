import { describe, expect, it } from 'vitest'
import {
  SHARE_BUNDLE_FORMAT,
  SHARE_BUNDLE_VERSION,
  buildShareBundle,
  buildShareBundleSignaturePayload,
  countShareBundle,
  normalizeShareBundle,
  shareBundleFileName
} from './shareBundle'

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
        { id: 'k1', type: 'directory', path: ' /home/alice/docs ', label: '文档', enabled: true, addedAt: 5 },
        { id: 'k2', type: 'file', path: '/opt/team/shared.md', label: '共享文件', enabled: true },
        { type: 'link', path: '/skip' },
        { type: 'file', path: '' }
      ],
      taskTemplates: [
        { id: 'task-tpl-1', name: '发布检查', goal: '检查发布前项目', status: 'completed', createdAt: 1, updatedAt: 2 },
        { id: '', name: '无效', goal: '会被忽略' }
      ],
      outputs: [
        {
          id: 'out-1',
          kind: 'text',
          title: '部署结果',
          content: 'token=abc123456 home /home/alice/project',
          files: ['/home/alice/report.txt', '/tmp/public.txt'],
          status: 'completed',
          workspace: '/home/alice/private'
        }
      ],
      homeDir: '/home/alice'
    })
    expect(bundle.format).toBe(SHARE_BUNDLE_FORMAT)
    expect(bundle.version).toBe(SHARE_BUNDLE_VERSION)
    expect(bundle.recipes).toHaveLength(1)
    expect(bundle.recipes[0]).toEqual({ id: 'recipe-1', name: '清理粘贴内容', steps: recipe.steps })
    expect(bundle.sqlTemplates[0].name).toBe('查询用户')
    expect(bundle.sqlTemplates[0]).not.toHaveProperty('usageCount')
    expect(bundle.emailTemplates[0]).not.toHaveProperty('to')
    expect(bundle.emailTemplates[0]).not.toHaveProperty('cc')
    expect(bundle.knowledge).toEqual([
      { type: 'directory', label: '文档', path: '~/docs' },
      { type: 'file', label: '共享文件', path: '…/shared.md' }
    ])
    expect(bundle.taskTemplates).toEqual([{ id: 'task-tpl-1', name: '发布检查', goal: '检查发布前项目' }])
    expect(bundle.outputs).toHaveLength(1)
    expect(bundle.outputs[0]).toMatchObject({ id: 'out-1', kind: 'text', title: '部署结果' })
    expect(bundle.outputs[0].content).not.toContain('abc123456')
    expect(bundle.outputs[0].content).toContain('~')
    expect(bundle.outputs[0].files).toEqual(['~/report.txt', '/tmp/public.txt'])
    expect(bundle.outputs[0]).not.toHaveProperty('workspace')
    expect(countShareBundle(bundle)).toEqual({
      recipes: 1,
      sqlTemplates: 1,
      emailTemplates: 1,
      knowledge: 2,
      taskTemplates: 1,
      outputs: 1
    })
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
      knowledge: 0,
      taskTemplates: 0,
      outputs: 0
    })
  })

  it('generates a dated file name', () => {
    expect(shareBundleFileName(new Date(2026, 11, 4))).toBe('ntoolbox-team-20261204.json')
  })

  it('normalizes optional signatures and keeps them out of the signed payload', () => {
    const bundle = buildShareBundle({ recipes: [recipe] })
    const parsed = normalizeShareBundle({ ...bundle, signature: 'c2lnbmF0dXJl' })
    expect(parsed.ok).toBe(true)
    expect(parsed.bundle.signature).toEqual({ algorithm: 'ed25519', keyId: '', value: 'c2lnbmF0dXJl' })
    expect(buildShareBundleSignaturePayload(parsed.bundle)).toBe(buildShareBundleSignaturePayload(bundle))
    expect(buildShareBundleSignaturePayload({ ...bundle, signature: { algorithm: 'ed25519', value: 'x' } })).toBe(
      buildShareBundleSignaturePayload(bundle)
    )
    expect(normalizeShareBundle({ ...bundle, signature: { algorithm: 'ed25519' } }).ok).toBe(false)
  })
})
