import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { log } from '../../utils'
import { isPathWithinBase } from '../../utils/sanitize'
import { writeFileAtomic } from '../../utils/atomicFile'
import { t } from '../i18n'
import { normalizeSkillParams, renderPromptTemplate } from './skillSchema'
import { runSkillInSandbox } from './skillSandbox'
import { getUserSkillsPath, resolveSkillFile } from './skills/paths'
import { approveSkillHandler, getSkill, getSkills, installSkill, uninstallSkill } from './skills'
import { parseSkillDraftJson, validateSkillDraft } from '../../../shared/skillDraft'

export const SKILL_DRAFT_TRIAL_TIMEOUT = 15000
const SKILL_DRAFT_MAX_REPAIR_ATTEMPTS = 2
const DRAFT_ID_PATTERN = /^draft_[0-9a-f]{16}$/
const DRAFT_TTL_MS = 24 * 60 * 60 * 1000
const trialPassed = new Map<string, string>()

function getDraftRootPath() {
  return path.join(path.dirname(getUserSkillsPath()), 'agent', 'skill-drafts')
}

function resolveDraftDir(draftId: string) {
  if (typeof draftId !== 'string' || !DRAFT_ID_PATTERN.test(draftId)) return ''
  const root = getDraftRootPath()
  const dir = path.join(root, draftId)
  return isPathWithinBase(dir, root) ? dir : ''
}

function hashContent(content: string) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex')
}

function getExistingSkillNames() {
  try {
    const list = getSkills()
    if (!Array.isArray(list)) return []
    return list
      .map((skill) => skill.name)
      .filter(Boolean)
      .slice(0, 120)
  } catch {
    return []
  }
}

function buildGenerateMessages(prompt: string, existingNames: string[]) {
  const system = [
    '你是 NToolBox 本地技能生成器。根据用户需求生成一个可直接运行的技能定义，并且只返回一个 JSON 对象，不要输出 Markdown 代码块或解释。',
    'JSON 字段要求：',
    '- name：小写字母、数字和连字符，最长 64 个字符，不能与已有技能重名；',
    '- version：语义化版本号，例如 "1.0.0"；',
    '- description：5 到 500 个字符，说明技能用途；',
    '- author：可选字符串；',
    '- category：code、database、document、general、security 之一；',
    '- tags：最多 8 个字符串标签；',
    '- icon：小写字母、数字、连字符组成的简短图标名；',
    '- parameters：根节点为 {"type":"object","properties":{...},"required":[...],"additionalProperties":false} 的 JSON Schema 子集；属性只能使用 type、description、enum、minimum、maximum、default、items、properties、required、additionalProperties；type 支持 string、number、integer、boolean、array、object；required 中的必填参数不能设置 default；嵌套层级不超过 4 层，参数总数不超过 32 个；',
    '- examples：1 到 5 个示例，格式为 {"input": {参数对象}, "output": "示例输出"}，且 input 必须符合 parameters；',
    '- handler 或 prompt 二选一：优先提供 handler。handler 必须是完整、自包含的 ES Module 源码字符串，使用 `export default async function handler(params, context) { ... }` 导出，返回 { success: true, content: "..." } 或 { success: false, error: "..." }；只能使用纯 JavaScript 计算，禁止 import、require、访问网络、读写文件、启动子进程或读取密钥，不要依赖 context 中的数据库/配置能力；无法本地计算的场景改用 prompt；',
    '- prompt：提示词模板字符串，可使用 {{参数名}} 占位符。',
    existingNames.length ? `已有技能名称（不要重名）：${existingNames.join(', ')}` : '当前没有已有技能名称限制。'
  ].join('\n')
  return [
    { role: 'system', content: system },
    { role: 'user', content: `技能需求：${prompt}` }
  ]
}

function buildRepairMessages(messages: any[], previousContent: string, errors: string[]) {
  return [
    ...messages,
    { role: 'assistant', content: previousContent },
    {
      role: 'user',
      content: `上一次生成的技能草稿未通过校验，请修正以下问题并只返回完整的 JSON 对象，不要包含 Markdown 或解释：\n- ${errors.join('\n- ')}`
    }
  ]
}

function evaluateDraft(raw: any) {
  const result = validateSkillDraft(raw, t)
  const errors = [...result.errors]
  if (result.ok && result.definition) {
    try {
      if (getSkill(result.definition.name)) {
        errors.push(t('技能名称 {p0} 已存在，请更换 name', { p0: result.definition.name }))
      }
    } catch {
      // 技能管理器尚未加载时由安装阶段再次校验
    }
  }
  const ok = errors.length === 0 && result.ok && Boolean(result.definition)
  return {
    ...result,
    errors,
    ok,
    definition: ok ? result.definition : null
  }
}

function checkAiContent(content: string) {
  const parsed = parseSkillDraftJson(content)
  if (!parsed.ok) {
    return {
      ok: false,
      errors: [t('AI 未返回有效的技能草稿 JSON')],
      warnings: [] as string[],
      evaluation: null
    }
  }
  const evaluation = evaluateDraft(parsed.value)
  return {
    ok: evaluation.ok,
    errors: evaluation.errors,
    warnings: evaluation.warnings,
    evaluation
  }
}

async function cleanupStaleDrafts() {
  const root = getDraftRootPath()
  try {
    const entries = await fs.promises.readdir(root, { withFileTypes: true })
    const now = Date.now()
    for (const entry of entries) {
      if (!entry.isDirectory() || !DRAFT_ID_PATTERN.test(entry.name)) continue
      const dir = path.join(root, entry.name)
      if (!isPathWithinBase(dir, root)) continue
      try {
        const stat = await fs.promises.stat(dir)
        if (now - stat.mtimeMs > DRAFT_TTL_MS) {
          await fs.promises.rm(dir, { recursive: true, force: true })
          trialPassed.delete(entry.name)
        }
      } catch {
        // 忽略单个旧草稿清理失败
      }
    }
  } catch {
    // 草稿目录不存在时忽略
  }
}

function buildDraftView(draftId: string, loaded: any) {
  const definition = loaded.definition
  return {
    id: draftId,
    kind: loaded.kind,
    name: definition.name,
    version: definition.version,
    description: definition.description,
    author: definition.author,
    category: definition.category,
    tags: definition.tags,
    icon: definition.icon,
    parameters: definition.parameters,
    examples: definition.examples,
    manifest: definition,
    handlerSource: loaded.handlerSource,
    promptContent: loaded.promptContent,
    handlerHash: loaded.handlerHash,
    files: [
      'skill.json',
      ...(loaded.handlerSource ? ['handler.js'] : []),
      ...(loaded.promptContent ? ['prompt.txt'] : [])
    ],
    createdAt: loaded.createdAt
  }
}

async function loadDraft(draftId: string): Promise<any> {
  const dir = resolveDraftDir(draftId)
  if (!dir) return { success: false, error: t('技能草稿不存在或已失效，请重新生成') }
  const manifestPath = path.join(dir, 'skill.json')
  let stat
  try {
    stat = await fs.promises.stat(dir)
    if (!stat.isDirectory()) return { success: false, error: t('技能草稿不存在或已失效，请重新生成') }
    if (!fs.existsSync(manifestPath)) return { success: false, error: t('技能草稿不存在或已失效，请重新生成') }
  } catch {
    return { success: false, error: t('技能草稿不存在或已失效，请重新生成') }
  }

  let manifest: any
  try {
    const text = await fs.promises.readFile(manifestPath, 'utf8')
    manifest = JSON.parse(text)
  } catch {
    return { success: false, error: t('技能草稿已损坏，请重新生成') }
  }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return { success: false, error: t('技能草稿已损坏，请重新生成') }
  }

  const extraErrors: string[] = []
  let handlerSource = ''
  let handlerPath = ''
  let promptContent = ''
  if (manifest.handler !== undefined) {
    if (manifest.handler !== 'handler.js') extraErrors.push(t('技能草稿文件引用无效'))
    const resolved = manifest.handler === 'handler.js' ? resolveSkillFile(dir, 'handler.js') : null
    if (resolved && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      try {
        handlerSource = await fs.promises.readFile(resolved, 'utf8')
        handlerPath = resolved
      } catch {
        // 读取失败按缺失处理
      }
    }
    if (!handlerSource) extraErrors.push(t('技能草稿缺少可用的脚本文件'))
  }
  if (manifest.promptTemplate !== undefined) {
    if (manifest.promptTemplate !== 'prompt.txt') extraErrors.push(t('技能草稿文件引用无效'))
    const resolved = manifest.promptTemplate === 'prompt.txt' ? resolveSkillFile(dir, 'prompt.txt') : null
    if (resolved && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      try {
        promptContent = await fs.promises.readFile(resolved, 'utf8')
      } catch {
        // 读取失败按缺失处理
      }
    }
    if (!promptContent) extraErrors.push(t('技能草稿缺少可用的 prompt 文件'))
  }

  const raw: Record<string, any> = { ...manifest }
  delete raw.handler
  delete raw.promptTemplate
  if (handlerSource) raw.handler = handlerSource
  if (promptContent) raw.prompt = promptContent
  const evaluation = validateSkillDraft(raw, t)
  const errors = [...extraErrors, ...evaluation.errors]
  const ok = errors.length === 0 && evaluation.ok && Boolean(evaluation.definition)
  const kind = handlerSource ? 'handler' : 'prompt'
  return {
    success: true,
    dir,
    kind,
    evaluation: { ...evaluation, errors, ok, definition: ok ? evaluation.definition : null },
    definition: ok ? evaluation.definition : null,
    handlerSource,
    handlerPath,
    promptContent,
    handlerHash: handlerSource ? hashContent(handlerSource) : '',
    createdAt: Math.round(stat.mtimeMs)
  }
}

async function writeDraftFiles(draftId: string, evaluation: any) {
  const dir = resolveDraftDir(draftId)
  const root = getDraftRootPath()
  if (!dir) throw new Error('invalid draft id')
  const definition = evaluation.definition
  const handlerSource = evaluation.handlerSource
  const promptContent = evaluation.promptContent
  await fs.promises.mkdir(root, { recursive: true, mode: 0o700 })
  await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 })
  try {
    await writeFileAtomic(path.join(dir, 'skill.json'), JSON.stringify(definition, null, 2), 'utf8')
    if (evaluation.kind === 'handler') {
      await writeFileAtomic(path.join(dir, 'handler.js'), handlerSource, 'utf8')
    } else {
      await writeFileAtomic(path.join(dir, 'prompt.txt'), promptContent, 'utf8')
    }
  } catch (error) {
    await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {})
    throw error
  }
  return dir
}

export async function generateSkillDraft(rawPrompt: any) {
  const prompt = typeof rawPrompt === 'string' ? rawPrompt.trim() : ''
  if (prompt.length < 5 || prompt.length > 2000) {
    return { success: false, error: t('请输入技能需求描述（5 到 2000 字）') }
  }
  await cleanupStaleDrafts()
  const messages = buildGenerateMessages(prompt, getExistingSkillNames())
  try {
    const { runOneShotAi } = await import('../ai/inline')
    const first: any = await runOneShotAi({ messages, maxTokens: 4096, temperature: 0.2, source: 'inline' })
    if (!first?.success) {
      return { success: false, error: first?.error || t('AI 生成技能草稿失败') }
    }
    let content = String(first.content || '')
    let check = checkAiContent(content)
    for (let attempt = 0; !check.ok && attempt < SKILL_DRAFT_MAX_REPAIR_ATTEMPTS; attempt += 1) {
      const repaired: any = await runOneShotAi({
        messages: buildRepairMessages(messages, content, check.errors),
        maxTokens: 4096,
        temperature: 0.1,
        source: 'inline'
      })
      if (!repaired?.success) {
        return {
          success: false,
          error:
            repaired?.error ||
            t('技能草稿未通过校验：{p0}', { p0: check.errors[0] || t('AI 未返回有效的技能草稿 JSON') }),
          errors: check.errors
        }
      }
      content = String(repaired.content || '')
      check = checkAiContent(content)
    }
    if (!check.ok || !check.evaluation || !check.evaluation.definition) {
      return {
        success: false,
        error: t('技能草稿未通过校验：{p0}', { p0: check.errors[0] || '' }),
        errors: check.errors
      }
    }

    const draftId = `draft_${crypto.randomBytes(8).toString('hex')}`
    await writeDraftFiles(draftId, check.evaluation)
    trialPassed.delete(draftId)
    const loaded = await loadDraft(draftId)
    if (!loaded.success || !loaded.definition) {
      await fs.promises.rm(resolveDraftDir(draftId), { recursive: true, force: true }).catch(() => {})
      return { success: false, error: loaded.error || t('技能草稿保存失败') }
    }
    return {
      success: true,
      draft: buildDraftView(draftId, loaded),
      validation: {
        valid: true,
        errors: [],
        warnings: check.warnings || []
      }
    }
  } catch (error) {
    log.error('生成技能草稿失败:', error)
    return { success: false, error: t('AI 生成技能草稿失败：{p0}', { p0: error?.message || String(error) }) }
  }
}

export async function validateSkillDraftById(rawDraftId: any) {
  const draftId = typeof rawDraftId === 'string' ? rawDraftId : ''
  const loaded = await loadDraft(draftId)
  if (!loaded.success) return { success: false, error: loaded.error }
  const evaluation = loaded.evaluation
  if (!evaluation?.ok || !loaded.definition) {
    return {
      success: true,
      valid: false,
      errors: evaluation?.errors || [t('技能草稿未通过校验')],
      warnings: evaluation?.warnings || [],
      draft: null
    }
  }
  return {
    success: true,
    valid: true,
    errors: [],
    warnings: evaluation.warnings || [],
    draft: buildDraftView(draftId, loaded)
  }
}

export async function trialSkillDraft(payload: any) {
  const draftId = typeof payload?.draftId === 'string' ? payload.draftId : ''
  const loaded = await loadDraft(draftId)
  if (!loaded.success) return { success: false, error: loaded.error }
  const evaluation = loaded.evaluation
  if (!evaluation?.ok || !loaded.definition) {
    return {
      success: false,
      error: t('技能草稿未通过校验：{p0}', { p0: evaluation?.errors?.[0] || '' })
    }
  }
  const definition = loaded.definition
  const paramsInput = payload?.params === undefined ? {} : payload.params
  const normalized = normalizeSkillParams(definition.parameters, paramsInput)
  if (normalized.error) return { success: false, error: normalized.error }
  const startedAt = Date.now()

  if (loaded.handlerSource) {
    try {
      const sandbox: any = await runSkillInSandbox({
        skill: {
          name: definition.name,
          version: definition.version,
          description: definition.description,
          parameters: definition.parameters,
          path: loaded.dir,
          handlerPath: loaded.handlerPath
        },
        params: normalized.params,
        runtime: { config: {} },
        timeoutMs: SKILL_DRAFT_TRIAL_TIMEOUT
      })
      if (!sandbox?.supported) {
        trialPassed.delete(draftId)
        return {
          success: false,
          error: t('当前环境不支持技能沙箱（{p0}），无法试用', { p0: sandbox?.reason || 'unsupported' })
        }
      }
      if (!sandbox.success) {
        trialPassed.delete(draftId)
        return {
          success: true,
          mode: 'handler',
          durationMs: Date.now() - startedAt,
          result: { success: false, error: sandbox.error || t('试用执行失败') }
        }
      }
      const result =
        sandbox.result && typeof sandbox.result === 'object'
          ? sandbox.result
          : { success: true, content: String(sandbox.result ?? '') }
      if (result.success === false) {
        trialPassed.delete(draftId)
      } else {
        trialPassed.set(draftId, loaded.handlerHash)
      }
      return { success: true, mode: 'handler', durationMs: Date.now() - startedAt, result }
    } catch (error) {
      trialPassed.delete(draftId)
      log.error('试用技能脚本失败:', error)
      return { success: false, error: t('试用执行失败：{p0}', { p0: error?.message || String(error) }) }
    }
  }

  if (loaded.promptContent) {
    const rendered = renderPromptTemplate(loaded.promptContent, normalized.params)
    if (rendered.error) {
      trialPassed.delete(draftId)
      return { success: false, error: rendered.error }
    }
    trialPassed.set(draftId, 'prompt')
    return {
      success: true,
      mode: 'prompt',
      durationMs: Date.now() - startedAt,
      result: { success: true, content: rendered.content }
    }
  }

  return { success: false, error: t('技能草稿没有可用的执行内容') }
}

export async function installSkillDraft(payload: any) {
  const draftId = typeof payload?.draftId === 'string' ? payload.draftId : ''
  const loaded = await loadDraft(draftId)
  if (!loaded.success) return { success: false, error: loaded.error }
  const evaluation = loaded.evaluation
  if (!evaluation?.ok || !loaded.definition) {
    return { success: false, error: t('技能草稿未通过校验：{p0}', { p0: evaluation?.errors?.[0] || '' }) }
  }
  const definition = loaded.definition
  const handlerHash = loaded.handlerHash
  const trialKey = handlerHash || 'prompt'
  if (trialPassed.get(draftId) !== trialKey) {
    return { success: false, error: t('请先完成一次成功的试用，再确认安装') }
  }
  if (handlerHash) {
    const expected = typeof payload?.handlerHash === 'string' ? payload.handlerHash : ''
    if (!expected || expected !== handlerHash) {
      return { success: false, error: t('脚本内容指纹不一致，请重新生成并试用') }
    }
  }

  const existing = getSkill(definition.name)
  if (existing?.type === 'builtin') {
    return { success: false, error: t('内置技能 {p0} 不能覆盖', { p0: definition.name }) }
  }
  const overwrite = payload?.overwrite === true
  if (existing && !overwrite) {
    return { success: false, error: t('目标技能已存在：{p0}', { p0: definition.name }) }
  }

  const installed = await installSkill(loaded.dir, { overwrite })
  if (!installed?.success) {
    return { success: false, error: installed?.error || t('安装技能草稿失败') }
  }

  if (handlerHash) {
    let approval: any
    try {
      approval = await approveSkillHandler(definition.name)
    } catch (error) {
      approval = { success: false, error: error?.message || String(error) }
    }
    if (!approval?.success || approval?.hash !== handlerHash) {
      await Promise.resolve(uninstallSkill(definition.name)).catch(() => {})
      return { success: false, error: approval?.error || t('技能脚本授权失败') }
    }
  }

  await discardSkillDraft(draftId)
  log.info(`通过 AI 草稿安装技能: ${definition.name} (${loaded.kind})`)
  return {
    success: true,
    name: definition.name,
    version: definition.version,
    kind: loaded.kind,
    handlerHash,
    approved: Boolean(handlerHash)
  }
}

export async function discardSkillDraft(rawDraftId: any) {
  const draftId = typeof rawDraftId === 'string' ? rawDraftId : ''
  const dir = resolveDraftDir(draftId)
  if (!dir) return { success: false, error: t('技能草稿不存在或已失效，请重新生成') }
  try {
    const stat = await fs.promises.stat(dir)
    if (!stat.isDirectory()) return { success: false, error: t('技能草稿不存在或已失效，请重新生成') }
    await fs.promises.rm(dir, { recursive: true, force: true })
    trialPassed.delete(draftId)
    return { success: true }
  } catch (error) {
    if (error?.code === 'ENOENT') {
      trialPassed.delete(draftId)
      return { success: false, error: t('技能草稿不存在或已失效，请重新生成') }
    }
    log.warn('清理技能草稿失败:', error)
    return { success: false, error: t('清理技能草稿失败：{p0}', { p0: error?.message || String(error) }) }
  }
}
