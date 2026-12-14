import { normalizeRecipes } from './recipes.js'
import { buildSqlTemplateExport } from './sqlTemplates.js'
import { normalizeEmailTemplate } from './emailTemplates.js'
import { normalizeAgentTaskTemplates } from './agentTask.js'
import { redactDiagnosticText } from './diagnostics.js'
import { WORK_OUTPUT_KINDS, WORK_OUTPUT_LIMITS, WORK_OUTPUT_STATUSES } from './workOutputs.js'
import { canonicalizeSignatureValue, normalizeManagedSignature } from './managedProfile.js'

export const SHARE_BUNDLE_FORMAT = 'ntoolbox-team-share'
export const SHARE_BUNDLE_VERSION = 3

export const SHARE_BUNDLE_LIMITS = Object.freeze({
  maxFileBytes: 2 * 1024 * 1024,
  maxRecipeName: 60,
  maxKnowledgePath: 1024,
  maxOutputs: 20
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
    body: template.body
  }
}

function baseNameOf(value) {
  const normalized = value.replace(/\\/g, '/').replace(/\/+$/, '')
  const index = normalized.lastIndexOf('/')
  return index >= 0 ? normalized.slice(index + 1) : normalized
}

function portableKnowledgePath(value, homeDir) {
  const raw = typeof value === 'string' ? value.trim().slice(0, SHARE_BUNDLE_LIMITS.maxKnowledgePath) : ''
  if (!raw) return ''
  const redacted = homeDir ? redactDiagnosticText(raw, { homeDir }) : raw
  if (redacted.startsWith('~')) return redacted
  const absolute = redacted.startsWith('/') || /^[A-Za-z]:[\\/]/.test(redacted) || redacted.startsWith('\\\\')
  if (!absolute) return redacted
  const baseName = baseNameOf(redacted)
  return baseName ? `…/${baseName}` : ''
}

function portableKnowledge(source, homeDir = '') {
  return {
    type: KNOWLEDGE_TYPES.has(source?.type) ? source.type : '',
    label: typeof source?.label === 'string' ? source.label.trim().slice(0, 120) : '',
    path: portableKnowledgePath(source?.path, homeDir)
  }
}

function portableTaskTemplate(template) {
  return { id: template.id, name: template.name, goal: template.goal }
}

function portableOutput(output, homeDir) {
  if (!output || typeof output !== 'object' || Array.isArray(output)) return null
  const id = typeof output.id === 'string' ? output.id.trim().slice(0, 128) : ''
  if (!id) return null
  const redact = (value, max) => redactDiagnosticText(String(value || ''), { homeDir }).slice(0, max)
  const title = redact(output.title, WORK_OUTPUT_LIMITS.titleLength)
  const content = redact(output.content, WORK_OUTPUT_LIMITS.contentLength)
  const files = Array.isArray(output.files)
    ? output.files
        .map((file) => redact(file, WORK_OUTPUT_LIMITS.workspaceLength))
        .filter(Boolean)
        .slice(0, WORK_OUTPUT_LIMITS.fileCount)
    : []
  if (!title && !content && !files.length) return null
  return {
    id,
    kind: WORK_OUTPUT_KINDS.includes(output.kind) ? output.kind : 'text',
    title,
    content,
    files,
    status: WORK_OUTPUT_STATUSES.includes(output.status) ? output.status : 'completed'
  }
}

// 签名覆盖去除 signature 字段后的规范化 bundle；对象键顺序固定，避免保存/重新导入后失效。
export function buildShareBundleSignaturePayload(bundle) {
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) return 'null'
  const unsigned = { ...bundle }
  delete unsigned.signature
  return canonicalizeSignatureValue(unsigned)
}

export function buildShareBundle({
  recipes = [],
  sqlTemplates = [],
  emailTemplates = [],
  knowledge = [],
  taskTemplates = [],
  outputs = [],
  homeDir = ''
}: any = {}) {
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
    knowledge: knowledge.map((item) => portableKnowledge(item, homeDir)).filter((item) => item.type && item.path),
    taskTemplates: normalizeAgentTaskTemplates(taskTemplates).map(portableTaskTemplate),
    outputs: (Array.isArray(outputs) ? outputs : [])
      .map((output) => portableOutput(output, homeDir))
      .filter(Boolean)
      .slice(0, SHARE_BUNDLE_LIMITS.maxOutputs)
  }
}

export function normalizeShareBundle(raw = undefined, { homeDir = '' }: any = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: '导入内容不是有效的团队资源文件' }
  }
  if (raw.format !== SHARE_BUNDLE_FORMAT) {
    return { ok: false, error: '导入内容不是有效的团队资源文件' }
  }
  if (Number(raw.version) > SHARE_BUNDLE_VERSION) {
    return { ok: false, error: '团队资源文件版本过高，请升级应用后再导入' }
  }
  const signature =
    raw.signature === undefined || raw.signature === null ? null : normalizeManagedSignature(raw.signature)
  if (signature?.error) return { ok: false, error: '团队资源签名格式无效' }
  const bundle: any = buildShareBundle({
    recipes: Array.isArray(raw.recipes) ? raw.recipes : [],
    sqlTemplates: Array.isArray(raw.sqlTemplates) ? raw.sqlTemplates : [],
    emailTemplates: Array.isArray(raw.emailTemplates) ? raw.emailTemplates : [],
    knowledge: Array.isArray(raw.knowledge) ? raw.knowledge : [],
    taskTemplates: Array.isArray(raw.taskTemplates) ? raw.taskTemplates : [],
    outputs: Array.isArray(raw.outputs) ? raw.outputs : [],
    homeDir
  })
  bundle.exportedAt = Math.max(0, Number(raw.exportedAt) || 0)
  if (signature) bundle.signature = signature
  return { ok: true, bundle }
}

export function countShareBundle(bundle) {
  return {
    recipes: Array.isArray(bundle?.recipes) ? bundle.recipes.length : 0,
    sqlTemplates: Array.isArray(bundle?.sqlTemplates) ? bundle.sqlTemplates.length : 0,
    emailTemplates: Array.isArray(bundle?.emailTemplates) ? bundle.emailTemplates.length : 0,
    knowledge: Array.isArray(bundle?.knowledge) ? bundle.knowledge.length : 0,
    taskTemplates: Array.isArray(bundle?.taskTemplates) ? bundle.taskTemplates.length : 0,
    outputs: Array.isArray(bundle?.outputs) ? bundle.outputs.length : 0
  }
}

export function shareBundleFileName(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0')
  return `ntoolbox-team-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}.json`
}
