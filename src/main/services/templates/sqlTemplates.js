import { getStorage } from '../sqlite/index.js'
import { t } from '../i18n.js'
import { log } from '../../utils'
import {
  SQL_TEMPLATE_ENGINES,
  SQL_TEMPLATE_LIMITS,
  SQL_TEMPLATE_OPERATE_TYPES,
  SQL_TEMPLATE_SIMILARITY_THRESHOLD,
  SQL_TEMPLATE_STATUSES,
  buildSqlTemplateExport,
  fillSqlTemplate,
  matchSqlTemplateKeyword,
  normalizeSqlTemplate,
  normalizeSqlTemplateImport,
  sqlTemplateHash,
  sqlTemplateSimilarity,
  validateSqlTemplate
} from '../../../shared/sqlTemplates.js'

let writeQueue = Promise.resolve()

function enqueue(task) {
  const run = writeQueue.catch(() => {}).then(task)
  writeQueue = run.catch(() => {})
  return run
}

function parsePayload(raw) {
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function rowToTemplate(row) {
  const payload = parsePayload(row.payload)
  return normalizeSqlTemplate({
    ...payload,
    id: row.id,
    name: row.name,
    engine: row.engine,
    operateType: row.operate_type,
    status: row.status,
    version: row.version,
    usageCount: row.usage_count,
    lastUsedAt: row.last_used_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  })
}

function templatePayload(template) {
  return JSON.stringify({
    description: template.description,
    body: template.body,
    variables: template.variables,
    tags: template.tags,
    history: template.history,
    source: template.source
  })
}

function newTemplateId() {
  return `tpl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

async function findDuplicate(db, template, excludeId = '') {
  const rows = await db.all('SELECT * FROM sql_templates ORDER BY updated_at DESC')
  let similar = null
  for (const row of rows) {
    if (row.id === excludeId) continue
    if (row.hash === template.hash) return { template: rowToTemplate(row), similarity: 1 }
    const candidate = rowToTemplate(row)
    const similarity = sqlTemplateSimilarity(template.body, candidate.body)
    if (similarity >= SQL_TEMPLATE_SIMILARITY_THRESHOLD && (!similar || similarity > similar.similarity)) {
      similar = { template: candidate, similarity }
    }
  }
  return similar
}

export async function listSqlTemplates(options = {}) {
  const db = await getStorage()
  const filters = []
  const params = []
  if (SQL_TEMPLATE_STATUSES.includes(options.status)) {
    filters.push('status = ?')
    params.push(options.status)
  }
  if (SQL_TEMPLATE_ENGINES.includes(options.engine)) {
    filters.push('engine = ?')
    params.push(options.engine)
  }
  if (SQL_TEMPLATE_OPERATE_TYPES.includes(options.operateType)) {
    filters.push('operate_type = ?')
    params.push(options.operateType)
  }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : ''
  const rows = await db.all(`SELECT * FROM sql_templates ${where} ORDER BY updated_at DESC`, params)
  const keyword = typeof options.query === 'string' ? options.query.trim().toLowerCase() : ''
  return rows.map(rowToTemplate).filter((template) => matchSqlTemplateKeyword(template, keyword))
}

export async function getSqlTemplate(id) {
  const templateId = String(id || '').trim()
  if (!templateId) return null
  const db = await getStorage()
  const row = await db.get('SELECT * FROM sql_templates WHERE id = ?', [templateId])
  return row ? rowToTemplate(row) : null
}

export async function saveSqlTemplate(input, options = {}) {
  const normalized = normalizeSqlTemplate(input)
  if (!normalized) return { success: false, error: t('模板数据无效') }
  const validation = validateSqlTemplate(normalized)
  if (!validation.ok) return { success: false, error: validation.errors.join('；') }

  return enqueue(async () => {
    const db = await getStorage()
    const existing = normalized.id
      ? await db
          .get('SELECT * FROM sql_templates WHERE id = ?', [normalized.id])
          .then((row) => (row ? rowToTemplate(row) : null))
      : null
    const duplicate = await findDuplicate(db, normalized, existing?.id || '')
    if (duplicate && options.allowDuplicate !== true) {
      return {
        success: false,
        code: 'duplicate',
        duplicate: { id: duplicate.template.id, name: duplicate.template.name, similarity: duplicate.similarity },
        error: t('已存在相同或高度相似的模板：{p0}', { p0: duplicate.template.name })
      }
    }

    const now = Date.now()
    const statusProvided = SQL_TEMPLATE_STATUSES.includes(input?.status)
    let template
    if (existing) {
      const bodyChanged = existing.body.trim() !== normalized.body.trim()
      template = {
        ...normalized,
        ...existing,
        name: normalized.name,
        description: normalized.description,
        engine: normalized.engine,
        operateType: normalized.operateType,
        body: normalized.body,
        variables: normalized.variables,
        tags: normalized.tags,
        status: statusProvided ? normalized.status : existing.status,
        version: bodyChanged ? existing.version + 1 : existing.version,
        hash: normalized.hash,
        history: bodyChanged
          ? [
              ...existing.history,
              { version: existing.version, body: existing.body, updatedAt: existing.updatedAt }
            ].slice(-SQL_TEMPLATE_LIMITS.history)
          : existing.history,
        updatedAt: now
      }
    } else {
      template = {
        ...normalized,
        id: normalized.id || newTemplateId(),
        status: statusProvided ? normalized.status : normalized.status,
        version: 1,
        usageCount: 0,
        lastUsedAt: 0,
        history: [],
        createdAt: now,
        updatedAt: now
      }
    }

    await db.run(
      `INSERT INTO sql_templates
        (id, name, engine, operate_type, status, version, hash, usage_count, last_used_at, created_at, updated_at, payload)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          engine = excluded.engine,
          operate_type = excluded.operate_type,
          status = excluded.status,
          version = excluded.version,
          hash = excluded.hash,
          usage_count = excluded.usage_count,
          last_used_at = excluded.last_used_at,
          updated_at = excluded.updated_at,
          payload = excluded.payload`,
      [
        template.id,
        template.name,
        template.engine,
        template.operateType,
        template.status,
        template.version,
        template.hash,
        template.usageCount,
        template.lastUsedAt,
        template.createdAt,
        template.updatedAt,
        templatePayload(template)
      ]
    )
    log.debug(`SQL 模板已保存：${template.id} v${template.version}`)
    return { success: true, template }
  })
}

export async function removeSqlTemplate(id) {
  const templateId = String(id || '').trim()
  if (!templateId) return { success: false, error: t('缺少模板 ID') }
  return enqueue(async () => {
    const db = await getStorage()
    await db.run('DELETE FROM sql_templates WHERE id = ?', [templateId])
    return { success: true }
  })
}

export async function setSqlTemplateStatus(id, status) {
  const templateId = String(id || '').trim()
  if (!templateId) return { success: false, error: t('缺少模板 ID') }
  if (!SQL_TEMPLATE_STATUSES.includes(status)) return { success: false, error: t('模板状态无效') }
  return enqueue(async () => {
    const db = await getStorage()
    const row = await db.get('SELECT * FROM sql_templates WHERE id = ?', [templateId])
    if (!row) return { success: false, error: t('模板不存在') }
    await db.run('UPDATE sql_templates SET status = ?, updated_at = ? WHERE id = ?', [status, Date.now(), templateId])
    const template = rowToTemplate(row)
    return { success: true, template: { ...template, status } }
  })
}

export async function touchSqlTemplateUsage(id) {
  const templateId = String(id || '').trim()
  if (!templateId) return false
  return enqueue(async () => {
    const db = await getStorage()
    await db.run('UPDATE sql_templates SET usage_count = usage_count + 1, last_used_at = ? WHERE id = ?', [
      Date.now(),
      templateId
    ])
    return true
  })
}

export async function generateSqlTemplate({ id, values = {}, allowDraft = false } = {}) {
  const template = await getSqlTemplate(id)
  if (!template) return { success: false, error: t('模板不存在') }
  if (template.status !== 'active' && !allowDraft) {
    return { success: false, code: 'inactive', error: t('模板尚未启用，请先在模板中心启用') }
  }
  const result = fillSqlTemplate(template, values)
  if (!result.sql.trim()) return { success: false, error: t('模板内容为空') }
  await touchSqlTemplateUsage(template.id)
  return {
    success: true,
    sql: result.sql,
    missing: result.missing,
    unresolved: result.unresolved,
    template: { ...template, usageCount: template.usageCount + 1, lastUsedAt: Date.now() }
  }
}

export async function exportSqlTemplates(ids = []) {
  const list = await listSqlTemplates()
  const wanted = Array.isArray(ids) ? new Set(ids.filter((id) => typeof id === 'string' && id)) : null
  const items = wanted?.size ? list.filter((template) => wanted.has(template.id)) : list
  return buildSqlTemplateExport(items)
}

export async function importSqlTemplates(payload) {
  const parsed = normalizeSqlTemplateImport(payload)
  if (!parsed.ok) return { success: false, error: parsed.error, imported: 0, skipped: 0, invalid: [] }
  let imported = 0
  let skipped = 0
  const failures = []
  for (const template of parsed.templates) {
    const result = await saveSqlTemplate(template, { allowDuplicate: false })
    if (result.success) imported += 1
    else if (result.code === 'duplicate') skipped += 1
    else failures.push({ name: template.name, error: result.error })
  }
  return {
    success: failures.length === 0,
    imported,
    skipped,
    invalid: [...parsed.invalid, ...failures]
  }
}

export { sqlTemplateHash }
