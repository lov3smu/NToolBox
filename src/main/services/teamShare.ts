// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { dialog } from 'electron'
import { log } from '../utils'
import { t } from './i18n'
import { getConfig, patchConfig } from './config'
import { getMainWindow } from '../windows/index'
import { addKnowledgeSource, getMemoryOverview } from './agent/memory'
import { listSqlTemplates, importSqlTemplates } from './templates/sqlTemplates'
import { listEmailTemplates, saveEmailTemplate } from './templates/emailTemplates'
import { normalizeRecipes } from '../../shared/recipes'
import {
  SQL_TEMPLATE_SIMILARITY_THRESHOLD,
  normalizeSqlTemplateImport,
  sqlTemplateSimilarity
} from '../../shared/sqlTemplates'
import {
  SHARE_BUNDLE_LIMITS,
  buildShareBundle,
  countShareBundle,
  normalizeShareBundle,
  shareBundleFileName
} from '../../shared/shareBundle'

const PREVIEW_TTL_MS = 10 * 60 * 1000
const PREVIEW_ITEM_LIMIT = 50

let pendingPreview = null

function parentWindow() {
  const window = getMainWindow()
  return window && !window.isDestroyed() ? window : undefined
}

async function readKnowledgeSources() {
  const overview = await getMemoryOverview('')
  return Array.isArray(overview?.knowledge) ? overview.knowledge : []
}

export async function exportTeamShare() {
  try {
    const bundle = buildShareBundle({
      recipes: getConfig()?.recipes,
      sqlTemplates: await listSqlTemplates(),
      emailTemplates: await listEmailTemplates(),
      knowledge: await readKnowledgeSources()
    })
    const counts = countShareBundle(bundle)
    const total = counts.recipes + counts.sqlTemplates + counts.emailTemplates + counts.knowledge
    if (!total) return { success: false, error: t('没有可导出的团队资源') }
    const content = JSON.stringify(bundle, null, 2)
    if (Buffer.byteLength(content, 'utf8') > SHARE_BUNDLE_LIMITS.maxFileBytes) {
      return { success: false, error: t('团队资源超过 2 MB，请精简后再导出') }
    }
    const picked = await dialog.showSaveDialog(parentWindow(), {
      title: t('导出团队资源'),
      defaultPath: shareBundleFileName(),
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    if (picked.canceled || !picked.filePath) return { success: false, canceled: true }
    await fs.promises.writeFile(picked.filePath, content, 'utf8')
    return { success: true, path: picked.filePath, counts }
  } catch (error) {
    log.error('导出团队资源失败:', error)
    return { success: false, error: error?.message || t('导出团队资源失败') }
  }
}

function normalizePathKey(value) {
  const resolved = path.resolve(value)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

async function importRecipes(incoming) {
  const current = normalizeRecipes(getConfig()?.recipes)
  const ids = new Set(current.map((recipe) => recipe.id))
  const names = new Set(current.map((recipe) => recipe.name))
  const merged = [...current]
  let imported = 0
  let skipped = 0
  for (const recipe of normalizeRecipes(incoming)) {
    if (ids.has(recipe.id) || names.has(recipe.name)) {
      skipped += 1
      continue
    }
    ids.add(recipe.id)
    names.add(recipe.name)
    merged.push(recipe)
    imported += 1
  }
  if (!imported) return { imported, skipped }
  const saved = await patchConfig({ recipes: merged })
  if (!saved) return { imported: 0, skipped: skipped + imported, error: t('保存配置失败') }
  return { imported, skipped }
}

async function importEmailTemplates(incoming) {
  const current = await listEmailTemplates()
  const keys = new Set(current.map((item) => `${item.name}\n${item.subject}`.toLowerCase()))
  let imported = 0
  let skipped = 0
  for (const item of incoming) {
    const key = `${item.name}\n${item.subject}`.toLowerCase()
    if (keys.has(key)) {
      skipped += 1
      continue
    }
    const result = await saveEmailTemplate({ ...item, id: '' })
    if (result.success) {
      keys.add(key)
      imported += 1
    } else {
      skipped += 1
    }
  }
  return { imported, skipped }
}

async function importKnowledge(incoming) {
  const current = await readKnowledgeSources()
  const keys = new Set(current.map((source) => `${source.type}\n${normalizePathKey(source.path)}`))
  let imported = 0
  let skipped = 0
  let missing = 0
  for (const item of incoming) {
    let stat
    try {
      stat = await fs.promises.stat(item.path)
    } catch {
      missing += 1
      continue
    }
    const type = item.type === 'directory' ? 'directory' : 'file'
    if ((type === 'directory' && !stat.isDirectory()) || (type === 'file' && !stat.isFile())) {
      missing += 1
      continue
    }
    const key = `${type}\n${normalizePathKey(item.path)}`
    if (keys.has(key)) {
      skipped += 1
      continue
    }
    const result = await addKnowledgeSource({ type, targetPath: item.path })
    if (result.success) {
      keys.add(key)
      if (result.duplicated) skipped += 1
      else imported += 1
    } else {
      skipped += 1
    }
  }
  return { imported, skipped, missing }
}

async function readTeamShareFile() {
  const picked = await dialog.showOpenDialog(parentWindow(), {
    title: t('导入团队资源'),
    properties: ['openFile'],
    filters: [{ name: 'JSON', extensions: ['json'] }]
  })
  if (picked.canceled || !picked.filePaths?.length) return { canceled: true }
  const filePath = picked.filePaths[0]
  const stat = await fs.promises.stat(filePath)
  if (stat.size > SHARE_BUNDLE_LIMITS.maxFileBytes) {
    return { success: false, error: t('团队资源文件超过 2 MB，无法导入') }
  }
  let raw
  try {
    raw = JSON.parse(await fs.promises.readFile(filePath, 'utf8'))
  } catch {
    return { success: false, error: t('导入文件不是有效的 JSON') }
  }
  const parsed = normalizeShareBundle(raw)
  if (!parsed.ok) return { success: false, error: t(parsed.error) }
  return { success: true, bundle: parsed.bundle, fileName: path.basename(filePath) }
}

function createPreviewBucket() {
  return { total: 0, newCount: 0, duplicateCount: 0, missingCount: 0, items: [] }
}

function addPreviewItem(bucket, item) {
  bucket.total += 1
  if (item.status === 'new') bucket.newCount += 1
  else if (item.status === 'duplicate') bucket.duplicateCount += 1
  else bucket.missingCount += 1
  if (bucket.items.length < PREVIEW_ITEM_LIMIT) bucket.items.push(item)
}

async function buildRecipePreview(bundle) {
  const current = normalizeRecipes(getConfig()?.recipes)
  const ids = new Set(current.map((recipe) => recipe.id))
  const names = new Set(current.map((recipe) => recipe.name))
  const bucket = createPreviewBucket()
  for (const recipe of normalizeRecipes(bundle.recipes)) {
    const duplicate = ids.has(recipe.id) || names.has(recipe.name)
    addPreviewItem(bucket, { name: recipe.name, status: duplicate ? 'duplicate' : 'new' })
  }
  return bucket
}

async function buildSqlPreview(bundle) {
  const parsed = normalizeSqlTemplateImport({ templates: bundle.sqlTemplates })
  const existing = await listSqlTemplates()
  const bucket = createPreviewBucket()
  for (const template of parsed.templates) {
    const duplicate = existing.some(
      (candidate) =>
        candidate.hash === template.hash ||
        sqlTemplateSimilarity(candidate.body, template.body) >= SQL_TEMPLATE_SIMILARITY_THRESHOLD
    )
    addPreviewItem(bucket, { name: template.name, status: duplicate ? 'duplicate' : 'new' })
  }
  bucket.invalidCount = parsed.invalid.length
  return bucket
}

async function buildEmailPreview(bundle) {
  const current = await listEmailTemplates()
  const keys = new Set(current.map((item) => `${item.name}\n${item.subject}`.toLowerCase()))
  const bucket = createPreviewBucket()
  for (const item of bundle.emailTemplates) {
    const duplicate = keys.has(`${item.name}\n${item.subject}`.toLowerCase())
    addPreviewItem(bucket, { name: item.name, status: duplicate ? 'duplicate' : 'new' })
  }
  return bucket
}

async function buildKnowledgePreview(bundle) {
  const current = await readKnowledgeSources()
  const keys = new Set(current.map((source) => `${source.type}\n${normalizePathKey(source.path)}`))
  const bucket = createPreviewBucket()
  for (const item of bundle.knowledge) {
    let status = 'missing'
    try {
      const stat = await fs.promises.stat(item.path)
      const type = item.type === 'directory' ? 'directory' : 'file'
      if ((type === 'directory' && stat.isDirectory()) || (type === 'file' && stat.isFile())) {
        status = keys.has(`${type}\n${normalizePathKey(item.path)}`) ? 'duplicate' : 'new'
      }
    } catch {
      status = 'missing'
    }
    addPreviewItem(bucket, { name: item.label || item.path, path: item.path, status })
  }
  return bucket
}

export async function previewTeamShare() {
  try {
    const loaded = await readTeamShareFile()
    if (loaded.canceled) return { success: false, canceled: true }
    if (!loaded.success) return loaded
    const { bundle, fileName } = loaded
    const preview = {
      recipes: await buildRecipePreview(bundle),
      sqlTemplates: await buildSqlPreview(bundle),
      emailTemplates: await buildEmailPreview(bundle),
      knowledge: await buildKnowledgePreview(bundle)
    }
    const token = crypto.randomUUID()
    pendingPreview = { token, bundle, createdAt: Date.now() }
    return {
      success: true,
      token,
      fileName,
      exportedAt: bundle.exportedAt,
      counts: countShareBundle(bundle),
      preview
    }
  } catch (error) {
    log.error('预览团队资源失败:', error)
    return { success: false, error: error?.message || t('导入团队资源失败') }
  }
}

function takePendingPreview(token) {
  if (!pendingPreview) return null
  if (typeof token !== 'string' || token !== pendingPreview.token) return null
  if (Date.now() - pendingPreview.createdAt > PREVIEW_TTL_MS) {
    pendingPreview = null
    return null
  }
  return pendingPreview
}

export async function applyTeamShare(token) {
  try {
    const pending = takePendingPreview(token)
    if (!pending) return { success: false, error: t('导入预览已过期，请重新选择文件') }
    const { bundle } = pending
    const recipeResult = await importRecipes(bundle.recipes)
    if (recipeResult.error) return { success: false, error: recipeResult.error }
    const sqlResult = await importSqlTemplates({ templates: bundle.sqlTemplates })
    const emailResult = await importEmailTemplates(bundle.emailTemplates)
    const knowledgeResult = await importKnowledge(bundle.knowledge)
    const summary = {
      recipes: recipeResult,
      sqlTemplates: { imported: sqlResult.imported || 0, skipped: sqlResult.skipped || 0 },
      emailTemplates: emailResult,
      knowledge: knowledgeResult
    }
    log.info(
      `导入团队资源完成: recipes ${summary.recipes.imported}, sql ${summary.sqlTemplates.imported}, mail ${summary.emailTemplates.imported}, knowledge ${summary.knowledge.imported}`
    )
    pendingPreview = null
    return { success: true, summary, counts: countShareBundle(bundle) }
  } catch (error) {
    log.error('导入团队资源失败:', error)
    return { success: false, error: error?.message || t('导入团队资源失败') }
  }
}
