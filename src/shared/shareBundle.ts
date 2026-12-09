import { normalizeRecipes } from './recipes.js'
import { buildSqlTemplateExport } from './sqlTemplates.js'
import { normalizeEmailTemplate } from './emailTemplates.js'

export const SHARE_BUNDLE_FORMAT = 'ntoolbox-team-share'
export const SHARE_BUNDLE_VERSION = 1

export const SHARE_BUNDLE_LIMITS = Object.freeze({
  maxFileBytes: 2 * 1024 * 1024,
  maxRecipeName: 60,
  maxKnowledgePath: 1024
})

const KNOWLEDGE_TYPES = new Set(['file', 'directory'])

function portableRecipe(recipe) {
  return { id: recipe.id, name: recipe.name, steps: recipe.steps }
}

function portableEmailTemplate(template) {
  return {
    id: template.id,
    name: template.name,
    subject: template.subject,
    format: template.format,
    body: template.body,
    to: template.to,
    cc: template.cc
  }
}

function portableKnowledge(source) {
  return {
    type: KNOWLEDGE_TYPES.has(source?.type) ? source.type : '',
    label: typeof source?.label === 'string' ? source.label.trim().slice(0, 120) : '',
    path: typeof source?.path === 'string' ? source.path.trim().slice(0, SHARE_BUNDLE_LIMITS.maxKnowledgePath) : ''
  }
}

export function buildShareBundle({ recipes = [], sqlTemplates = [], emailTemplates = [], knowledge = [] }: any = {}) {
  const sqlPortable = buildSqlTemplateExport(sqlTemplates).templates
  const emailPortable = emailTemplates
    .map((item) => normalizeEmailTemplate(item))
    .filter((item) => item.name && item.subject && item.body)
    .map(portableEmailTemplate)
  return {
    format: SHARE_BUNDLE_FORMAT,
    version: SHARE_BUNDLE_VERSION,
    exportedAt: Date.now(),
    recipes: normalizeRecipes(recipes).map(portableRecipe),
    sqlTemplates: sqlPortable,
    emailTemplates: emailPortable,
    knowledge: knowledge.map(portableKnowledge).filter((item) => item.type && item.path)
  }
}

export function normalizeShareBundle(raw = undefined) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: '导入内容不是有效的团队资源文件' }
  }
  if (raw.format !== SHARE_BUNDLE_FORMAT) {
    return { ok: false, error: '导入内容不是有效的团队资源文件' }
  }
  if (Number(raw.version) > SHARE_BUNDLE_VERSION) {
    return { ok: false, error: '团队资源文件版本过高，请升级应用后再导入' }
  }
  const bundle = buildShareBundle({
    recipes: Array.isArray(raw.recipes) ? raw.recipes : [],
    sqlTemplates: Array.isArray(raw.sqlTemplates) ? raw.sqlTemplates : [],
    emailTemplates: Array.isArray(raw.emailTemplates) ? raw.emailTemplates : [],
    knowledge: Array.isArray(raw.knowledge) ? raw.knowledge : []
  })
  bundle.exportedAt = Math.max(0, Number(raw.exportedAt) || 0)
  return { ok: true, bundle }
}

export function countShareBundle(bundle) {
  return {
    recipes: Array.isArray(bundle?.recipes) ? bundle.recipes.length : 0,
    sqlTemplates: Array.isArray(bundle?.sqlTemplates) ? bundle.sqlTemplates.length : 0,
    emailTemplates: Array.isArray(bundle?.emailTemplates) ? bundle.emailTemplates.length : 0,
    knowledge: Array.isArray(bundle?.knowledge) ? bundle.knowledge.length : 0
  }
}

export function shareBundleFileName(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0')
  return `ntoolbox-team-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}.json`
}
