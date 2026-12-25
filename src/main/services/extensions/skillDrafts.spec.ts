import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const testRoot = path.join(os.tmpdir(), `ntoolbox-skill-draft-${process.pid}-${Date.now()}`)
const userData = path.join(testRoot, 'userData')

const mocks = vi.hoisted(() => ({
  runOneShotAi: vi.fn(),
  runSkillInSandbox: vi.fn(),
  getSkill: vi.fn(),
  getSkills: vi.fn(),
  installSkill: vi.fn(),
  uninstallSkill: vi.fn(),
  approveSkillHandler: vi.fn()
}))

vi.mock('electron', () => ({
  app: { getPath: () => userData }
}))

vi.mock('../../utils', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

vi.mock('../ai/inline', () => ({
  runOneShotAi: mocks.runOneShotAi
}))

vi.mock('./skillSandbox', () => ({
  runSkillInSandbox: mocks.runSkillInSandbox
}))

vi.mock('./skills', () => ({
  getSkill: mocks.getSkill,
  getSkills: mocks.getSkills,
  installSkill: mocks.installSkill,
  uninstallSkill: mocks.uninstallSkill,
  approveSkillHandler: mocks.approveSkillHandler
}))

const { discardSkillDraft, generateSkillDraft, installSkillDraft, trialSkillDraft, validateSkillDraftById } =
  await import('./skillDrafts')

const handlerSource =
  'export default async function handler(params) { return { success: true, content: String(params.text || "") } }'

function handlerDraft(overrides = {}) {
  return {
    name: 'text-echo',
    version: '1.0.0',
    description: '回显输入的文本内容',
    author: 'AI 生成',
    category: 'code',
    tags: ['text'],
    icon: 'code',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: '需要回显的文本' },
        indent: { type: 'integer', minimum: 0, maximum: 8, default: 2 }
      },
      required: ['text'],
      additionalProperties: false
    },
    examples: [{ input: { text: 'hello' }, output: 'hello' }],
    handler: handlerSource,
    ...overrides
  }
}

function promptDraft(overrides = {}) {
  return {
    name: 'text-translate',
    version: '1.0.0',
    description: '把输入文本包装为翻译提示词',
    category: 'general',
    tags: ['prompt'],
    icon: 'doc',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: '原文' }
      },
      required: ['text'],
      additionalProperties: false
    },
    examples: [{ input: { text: '你好' }, output: '请翻译：你好' }],
    prompt: '请翻译：{{text}}',
    ...overrides
  }
}

function aiSuccess(content: any) {
  return { success: true, content: typeof content === 'string' ? content : JSON.stringify(content), model: 'mock' }
}

beforeEach(() => {
  fs.rmSync(testRoot, { recursive: true, force: true })
  fs.mkdirSync(userData, { recursive: true })
  for (const mock of Object.values(mocks)) mock.mockReset()
  mocks.getSkill.mockReturnValue(undefined)
  mocks.getSkills.mockReturnValue([])
  mocks.installSkill.mockImplementation(async (skillPath, options = {}) => {
    const manifest = JSON.parse(fs.readFileSync(path.join(skillPath, 'skill.json'), 'utf8'))
    const target = path.join(userData, 'skills', manifest.name)
    if (fs.existsSync(target) && !options.overwrite) {
      return { success: false, error: `目标技能已存在：${manifest.name}` }
    }
    fs.rmSync(target, { recursive: true, force: true })
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.cpSync(skillPath, target, { recursive: true })
    return { success: true, name: manifest.name, version: manifest.version }
  })
  mocks.uninstallSkill.mockResolvedValue({ success: true })
  mocks.approveSkillHandler.mockImplementation(async (name) => ({
    success: true,
    name,
    hash: crypto
      .createHash('sha256')
      .update(fs.readFileSync(path.join(userData, 'skills', name, 'handler.js')))
      .digest('hex')
  }))
})

afterAll(() => {
  fs.rmSync(testRoot, { recursive: true, force: true })
})

describe('AI 技能草稿生成', () => {
  it('生成草稿并在校验失败后自动修复', async () => {
    mocks.getSkills.mockReturnValue([{ name: 'toolbox' }])
    const invalid = handlerDraft({ name: 'Bad Name' })
    mocks.runOneShotAi.mockResolvedValueOnce(aiSuccess('```json\n' + JSON.stringify(invalid) + '\n```'))
    mocks.runOneShotAi.mockResolvedValueOnce(aiSuccess(handlerDraft()))

    const result = await generateSkillDraft('生成一个文本回显工具')
    expect(result.success).toBe(true)
    expect(mocks.runOneShotAi).toHaveBeenCalledTimes(2)
    const firstMessages = mocks.runOneShotAi.mock.calls[0][0].messages
    expect(firstMessages[0].content).toContain('已有技能名称')
    expect(firstMessages[0].content).toContain('toolbox')
    const repairMessages = mocks.runOneShotAi.mock.calls[1][0].messages
    expect(repairMessages.at(-1).content).toContain('name')
    expect(repairMessages.at(-2)).toMatchObject({ role: 'assistant' })

    const draft = result.draft
    expect(draft).toMatchObject({
      kind: 'handler',
      name: 'text-echo',
      version: '1.0.0',
      handlerHash: crypto.createHash('sha256').update(handlerSource, 'utf8').digest('hex')
    })
    expect(draft.id).toMatch(/^draft_[0-9a-f]{16}$/)
    expect(draft.dir).toBeUndefined()
    expect(draft.files).toEqual(['skill.json', 'handler.js'])
    const draftDir = path.join(userData, 'agent', 'skill-drafts', draft.id)
    expect(fs.existsSync(path.join(draftDir, 'skill.json'))).toBe(true)
    expect(fs.readFileSync(path.join(draftDir, 'handler.js'), 'utf8')).toBe(handlerSource)
    expect(result.validation).toEqual({ valid: true, errors: [], warnings: [] })
  })

  it('拒绝过短需求、AI 失败与无法修复的草稿', async () => {
    expect((await generateSkillDraft('x')).success).toBe(false)
    expect(mocks.runOneShotAi).not.toHaveBeenCalled()

    mocks.runOneShotAi.mockResolvedValueOnce({ success: false, error: '无可用模型' })
    expect(await generateSkillDraft('生成一个可用的技能')).toMatchObject({ success: false, error: '无可用模型' })

    mocks.runOneShotAi.mockResolvedValueOnce(aiSuccess('不是 JSON'))
    mocks.runOneShotAi.mockResolvedValueOnce(aiSuccess(handlerDraft({ name: 'Bad_Name' })))
    const invalid = await generateSkillDraft('生成一个不可用的技能')
    expect(invalid.success).toBe(false)
    expect(invalid.errors.length).toBeGreaterThan(0)
    expect(invalid.error).toContain('未通过校验')
    expect(mocks.runOneShotAi).toHaveBeenCalledTimes(4)
  })

  it('技能名称冲突时要求 AI 更换名称', async () => {
    const draft = handlerDraft({ name: 'dup-skill' })
    mocks.getSkill.mockImplementation((name) => (name === 'dup-skill' ? { name, type: 'user' } : undefined))
    mocks.runOneShotAi.mockResolvedValueOnce(aiSuccess(draft))
    mocks.runOneShotAi.mockResolvedValueOnce(aiSuccess(draft))
    const conflict = await generateSkillDraft('生成重名技能')
    expect(conflict.success).toBe(false)
    expect(conflict.error).toContain('已存在')

    mocks.getSkill.mockImplementation((name) => (name === 'dup-skill' ? { name, type: 'user' } : undefined))
    mocks.runOneShotAi.mockReset()
    mocks.runOneShotAi.mockResolvedValueOnce(aiSuccess(draft))
    mocks.runOneShotAi.mockResolvedValueOnce(aiSuccess(handlerDraft({ name: 'fresh-skill' })))
    const fixed = await generateSkillDraft('生成重名技能')
    expect(fixed.success).toBe(true)
    expect(fixed.draft.name).toBe('fresh-skill')
  })
})

describe('草稿校验、试用与安装', () => {
  it('handler 草稿必须先试用再按指纹授权安装', async () => {
    mocks.runOneShotAi.mockResolvedValueOnce(aiSuccess(handlerDraft()))
    const generated = await generateSkillDraft('生成文本回显工具')
    const draft = generated.draft

    const validated = await validateSkillDraftById(draft.id)
    expect(validated).toMatchObject({ success: true, valid: true, errors: [] })
    expect(validated.draft.id).toBe(draft.id)

    const beforeTrial = await installSkillDraft({ draftId: draft.id, handlerHash: draft.handlerHash })
    expect(beforeTrial.success).toBe(false)
    expect(beforeTrial.error).toContain('试用')

    const missingParam = await trialSkillDraft({ draftId: draft.id, params: {} })
    expect(missingParam.success).toBe(false)
    expect(missingParam.error).toContain('text')

    mocks.runSkillInSandbox.mockResolvedValueOnce({
      supported: true,
      success: true,
      result: { success: true, content: 'hello' }
    })
    const trial = await trialSkillDraft({ draftId: draft.id, params: { text: 'hello' } })
    expect(trial).toMatchObject({ success: true, mode: 'handler', result: { success: true, content: 'hello' } })
    const sandboxArg = mocks.runSkillInSandbox.mock.calls[0][0]
    expect(sandboxArg.skill.name).toBe('text-echo')
    expect(sandboxArg.skill.handlerPath).toBe(path.join(userData, 'agent', 'skill-drafts', draft.id, 'handler.js'))
    expect(sandboxArg.params).toEqual({ text: 'hello', indent: 2 })
    expect(sandboxArg.runtime).toEqual({ config: {} })

    const wrongHash = await installSkillDraft({ draftId: draft.id, handlerHash: 'bad-hash' })
    expect(wrongHash.success).toBe(false)
    expect(wrongHash.error).toContain('指纹')

    mocks.installSkill.mockImplementationOnce(async (skillPath) => {
      const target = path.join(userData, 'skills', 'text-echo')
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.cpSync(skillPath, target, { recursive: true })
      return { success: true, name: 'text-echo', version: '1.0.0' }
    })
    const installed = await installSkillDraft({ draftId: draft.id, handlerHash: draft.handlerHash })
    expect(installed).toMatchObject({
      success: true,
      name: 'text-echo',
      version: '1.0.0',
      kind: 'handler',
      handlerHash: draft.handlerHash,
      approved: true
    })
    expect(mocks.installSkill).toHaveBeenCalledWith(path.join(userData, 'agent', 'skill-drafts', draft.id), {
      overwrite: false
    })
    expect(mocks.approveSkillHandler).toHaveBeenCalledWith('text-echo')
    expect(fs.existsSync(path.join(userData, 'agent', 'skill-drafts', draft.id))).toBe(false)
  })

  it('prompt 草稿试用渲染预览，安装不需要脚本授权', async () => {
    mocks.runOneShotAi.mockResolvedValueOnce(aiSuccess(promptDraft()))
    const generated = await generateSkillDraft('生成翻译提示词技能')
    expect(generated.success).toBe(true)
    const draft = generated.draft
    expect(draft.kind).toBe('prompt')
    expect(draft.handlerHash).toBe('')
    expect(draft.files).toEqual(['skill.json', 'prompt.txt'])

    const trial = await trialSkillDraft({ draftId: draft.id, params: { text: '你好' } })
    expect(trial).toMatchObject({
      success: true,
      mode: 'prompt',
      result: { success: true, content: '请翻译：你好' }
    })
    expect(mocks.runSkillInSandbox).not.toHaveBeenCalled()

    const installed = await installSkillDraft({ draftId: draft.id })
    expect(installed).toMatchObject({
      success: true,
      name: 'text-translate',
      kind: 'prompt',
      handlerHash: '',
      approved: false
    })
    expect(mocks.approveSkillHandler).not.toHaveBeenCalled()
    expect(fs.existsSync(path.join(userData, 'agent', 'skill-drafts', draft.id))).toBe(false)
  })

  it('沙箱不可用或执行失败时不能通过安装门禁', async () => {
    mocks.runOneShotAi.mockResolvedValueOnce(aiSuccess(handlerDraft()))
    const draft = (await generateSkillDraft('生成文本回显工具')).draft

    mocks.runSkillInSandbox.mockResolvedValueOnce({ supported: false, reason: 'runtime' })
    const unsupported = await trialSkillDraft({ draftId: draft.id, params: { text: 'hi' } })
    expect(unsupported.success).toBe(false)
    expect(unsupported.error).toContain('沙箱')

    mocks.runSkillInSandbox.mockResolvedValueOnce({ supported: true, success: false, error: '执行异常' })
    const crashed = await trialSkillDraft({ draftId: draft.id, params: { text: 'hi' } })
    expect(crashed).toMatchObject({
      success: true,
      result: { success: false, error: '执行异常' }
    })
    expect((await installSkillDraft({ draftId: draft.id, handlerHash: draft.handlerHash })).success).toBe(false)

    mocks.runSkillInSandbox.mockResolvedValueOnce({
      supported: true,
      success: true,
      result: { success: false, error: 'handler 返回失败' }
    })
    const failedResult = await trialSkillDraft({ draftId: draft.id, params: { text: 'hi' } })
    expect(failedResult.result.success).toBe(false)
    expect((await installSkillDraft({ draftId: draft.id, handlerHash: draft.handlerHash })).success).toBe(false)

    mocks.runSkillInSandbox.mockResolvedValueOnce({
      supported: true,
      success: true,
      result: { success: true, content: 'hi' }
    })
    expect((await trialSkillDraft({ draftId: draft.id, params: { text: 'hi' } })).success).toBe(true)
    expect((await installSkillDraft({ draftId: draft.id, handlerHash: draft.handlerHash })).success).toBe(true)
  })

  it('授权失败时回滚已安装技能并保留草稿', async () => {
    mocks.runOneShotAi.mockResolvedValueOnce(aiSuccess(handlerDraft()))
    const draft = (await generateSkillDraft('生成文本回显工具')).draft
    mocks.runSkillInSandbox.mockResolvedValueOnce({
      supported: true,
      success: true,
      result: { success: true, content: 'hello' }
    })
    await trialSkillDraft({ draftId: draft.id, params: { text: 'hello' } })
    mocks.approveSkillHandler.mockResolvedValueOnce({ success: false, error: '写入授权失败' })
    const result = await installSkillDraft({ draftId: draft.id, handlerHash: draft.handlerHash })
    expect(result).toMatchObject({ success: false, error: '写入授权失败' })
    expect(mocks.uninstallSkill).toHaveBeenCalledWith('text-echo')
    expect(fs.existsSync(path.join(userData, 'agent', 'skill-drafts', draft.id))).toBe(true)
  })

  it('安装失败时返回错误且保留草稿', async () => {
    mocks.runOneShotAi.mockResolvedValueOnce(aiSuccess(promptDraft()))
    const draft = (await generateSkillDraft('生成翻译提示词技能')).draft
    await trialSkillDraft({ draftId: draft.id, params: { text: '你好' } })
    mocks.installSkill.mockResolvedValueOnce({ success: false, error: '磁盘已满' })
    const result = await installSkillDraft({ draftId: draft.id })
    expect(result).toMatchObject({ success: false, error: '磁盘已满' })
    expect(mocks.approveSkillHandler).not.toHaveBeenCalled()
    expect(fs.existsSync(path.join(userData, 'agent', 'skill-drafts', draft.id))).toBe(true)
  })
})

describe('草稿文件安全与清理', () => {
  it('篡改草稿文件后会校验失败并阻止试用与安装', async () => {
    mocks.runOneShotAi.mockResolvedValueOnce(aiSuccess(handlerDraft()))
    const draft = (await generateSkillDraft('生成文本回显工具')).draft
    const draftDir = path.join(userData, 'agent', 'skill-drafts', draft.id)
    fs.writeFileSync(path.join(draftDir, 'handler.js'), 'async function handler() { return { success: true } }', 'utf8')
    const invalid = await validateSkillDraftById(draft.id)
    expect(invalid).toMatchObject({ success: true, valid: false })
    expect(invalid.errors.join('\n')).toContain('export default')
    expect((await trialSkillDraft({ draftId: draft.id, params: { text: 'x' } })).success).toBe(false)
    expect((await installSkillDraft({ draftId: draft.id, handlerHash: draft.handlerHash })).success).toBe(false)
    expect(mocks.runSkillInSandbox).not.toHaveBeenCalled()
  })

  it('拒绝路径穿越的草稿 ID，放弃草稿后清理目录', async () => {
    expect((await validateSkillDraftById('../skills')).success).toBe(false)
    expect((await trialSkillDraft({ draftId: 'draft_../../x', params: {} })).success).toBe(false)
    expect((await discardSkillDraft('draft_not-valid')).success).toBe(false)

    mocks.runOneShotAi.mockResolvedValueOnce(aiSuccess(promptDraft()))
    const draft = (await generateSkillDraft('生成翻译提示词技能')).draft
    const draftDir = path.join(userData, 'agent', 'skill-drafts', draft.id)
    expect(fs.existsSync(draftDir)).toBe(true)
    expect(await discardSkillDraft(draft.id)).toEqual({ success: true })
    expect(fs.existsSync(draftDir)).toBe(false)
    expect((await discardSkillDraft(draft.id)).success).toBe(false)
    expect((await validateSkillDraftById(draft.id)).success).toBe(false)
  })
})
