async function runScript(params, context) {
  const { log, generateSQLFile } = context

  log.debug('执行 sql-script Skill：script')

  const result = await generateSQLFile({
    database: params.database,
    operateType: params.operate_type,
    scriptType: params.script_type,
    dirName: params.dir_name,
    usage: params.usage,
    content: params.content
  })

  if (!result.success) return { success: false, error: result.error || '生成SQL脚本失败' }

  return {
    success: true,
    content: `SQL脚本已成功生成：${result.filename}`,
    metadata: {
      action: 'script',
      filename: result.filename,
      file_path: result.filePath,
      target_path: result.targetPath
    }
  }
}

async function runDictionary(params, context) {
  const { log, executeDictionarySql } = context

  log.debug('执行 sql-script Skill：dictionary')

  if (!executeDictionarySql) {
    return { success: false, error: 'executeDictionarySql 函数未提供' }
  }

  if (params.dict_list && params.dict_list.length > 0) {
    log.debug(`批量模式：生成 ${params.dict_list.length} 个字典`)
    const result = await executeDictionarySql(params)

    if (!result.success) return { success: false, error: result.error }

    return {
      success: true,
      content: result.message,
      metadata: {
        action: 'dictionary',
        files: result.files,
        total_dicts: result.total_dicts,
        merge_strategy: result.merge_strategy,
        translations: result.translations
      }
    }
  }

  if (params.dict_name && params.dict_values) {
    log.debug('单字典模式')
    const result = await executeDictionarySql(params)

    if (!result.success) return { success: false, error: result.error }

    return {
      success: true,
      content: result.message,
      metadata: {
        action: 'dictionary',
        filename: result.filename,
        file_path: result.file_path,
        translations: result.translations,
        sql_content: result.sql_content
      }
    }
  }

  return {
    success: false,
    error: '缺少必要参数：需要 dict_list（批量）或 dict_name + dict_values（单字典）'
  }
}

async function runFunctionGroup(params, context) {
  const { log, executeFunctionGroupSql } = context

  log.debug('执行 sql-script Skill：function_group')

  if (!executeFunctionGroupSql) {
    return { success: false, error: 'executeFunctionGroupSql 函数未提供' }
  }

  const result = await executeFunctionGroupSql(params)

  if (!result.success) return { success: false, error: result.error }

  return {
    success: true,
    content: result.message,
    metadata: {
      action: 'function_group',
      filename: result.filename,
      file_path: result.file_path,
      translations: result.translations,
      sql_content: result.sql_content
    }
  }
}

function runConfig(context) {
  const config = context.getConfig()
  const databases = config.sql_generator.databases || []
  const scriptTypes = (config.sql_generator.script_types || []).map((st) => ({
    name: st.name,
    description: st.description
  }))

  return {
    success: true,
    content: `配置信息：
数据库列表：${databases.join(', ') || '无'}
脚本类型：${scriptTypes.map((st) => st.name).join(', ') || '无'}
开发者：${config.sql_generator.developer.ch_name} (${config.sql_generator.developer.en_name})`,
    metadata: {
      action: 'config',
      databases,
      script_types: scriptTypes,
      operate_types: [
        { name: 'FIX', description: '修复脚本' },
        { name: 'PUBLISH', description: '发布脚本' },
        { name: 'QUERY', description: '查询脚本' }
      ],
      developer: {
        ch_name: config.sql_generator.developer.ch_name,
        en_name: config.sql_generator.developer.en_name
      }
    }
  }
}

function formatTemplateList(templates) {
  if (!templates.length) {
    return '模板库为空。\n可以先执行 action=template, template_action=learn 从历史脚本学习模板。'
  }
  return templates
    .map((template) => {
      const status = template.status === 'active' ? '已启用' : '草稿'
      const variables = template.variables.length ? template.variables.join('、') : '无变量'
      return `- [${status}] ${template.name} (${template.id}) v${template.version} · ${template.operateType} · ${variables}`
    })
    .join('\n')
}

async function runTemplate(params, context) {
  const { log, sqlTemplatesList, sqlTemplateGenerate, sqlTemplateInfer, sqlTemplateLearn, t } = context
  const templateAction = params.template_action || 'list'

  log.debug(`执行 sql-script Skill：template/${templateAction}`)

  if (typeof sqlTemplatesList !== 'function') {
    return { success: false, error: 'SQL 模板服务未接入' }
  }

  if (templateAction === 'list') {
    const templates = await sqlTemplatesList({
      status: params.status,
      query: params.query
    })
    return {
      success: true,
      content: `共 ${templates.length} 个团队 SQL 模板：\n${formatTemplateList(templates)}`,
      metadata: {
        action: 'template',
        template_action: 'list',
        templates: templates.map((template) => ({
          id: template.id,
          name: template.name,
          status: template.status,
          version: template.version,
          operate_type: template.operateType,
          engine: template.engine,
          variables: template.variables,
          usage_count: template.usageCount
        }))
      }
    }
  }

  if (templateAction === 'generate') {
    const templateId = typeof params.template_id === 'string' ? params.template_id.trim() : ''
    if (!templateId) return { success: false, error: '缺少参数：template_id' }
    if (typeof sqlTemplateGenerate !== 'function') return { success: false, error: 'SQL 模板服务未接入' }

    let values =
      params.template_values && typeof params.template_values === 'object' ? { ...params.template_values } : {}
    if (params.intent) {
      if (typeof sqlTemplateInfer !== 'function') return { success: false, error: 'SQL 模板推断服务未接入' }
      const inferred = await sqlTemplateInfer({
        templateId,
        intent: params.intent,
        connection: params.connection || '',
        database: params.database || '',
        table: params.table || ''
      })
      if (!inferred.success) return inferred
      values = { ...inferred.values, ...values }
    }

    const result = await sqlTemplateGenerate({ id: templateId, values, allowDraft: params.allow_draft === true })
    if (!result.success) return { success: false, error: result.error, code: result.code }

    const missing = result.missing || []
    return {
      success: true,
      content: `已根据模板「${result.template.name}」生成 SQL${missing.length ? `（未填变量：${missing.join('、')}）` : ''}：\n${result.sql}`,
      metadata: {
        action: 'template',
        template_action: 'generate',
        template_id: result.template.id,
        template_name: result.template.name,
        version: result.template.version,
        sql_content: result.sql,
        missing,
        unresolved: result.unresolved || []
      }
    }
  }

  if (templateAction === 'learn') {
    if (typeof sqlTemplateLearn !== 'function') return { success: false, error: 'SQL 模板学习服务未接入' }
    const result = await sqlTemplateLearn({
      text: params.content,
      filePath: params.file_path,
      engine: params.engine,
      operateType: params.operate_type,
      name: params.usage
    })
    if (!result.success) {
      return { success: false, error: result.error, code: result.code, duplicate: result.duplicate }
    }
    const template = result.template
    return {
      success: true,
      content: `已学习模板草稿「${template.name}」（${template.id}），变量：${template.variables.join('、') || '无'}。请在模板中心确认后启用。`,
      metadata: {
        action: 'template',
        template_action: 'learn',
        template_id: template.id,
        name: template.name,
        status: template.status,
        variables: template.variables,
        model: result.model
      }
    }
  }

  return { success: false, error: t('不支持的 template_action：{p0}', { p0: templateAction }) }
}

export default async function handler(params, context) {
  switch (params.action) {
    case 'dictionary':
      return runDictionary(params, context)
    case 'function_group':
      return runFunctionGroup(params, context)
    case 'config':
      return runConfig(context)
    case 'template':
      return runTemplate(params, context)
    case 'script':
      return runScript(params, context)
    default:
      return { success: false, error: 'action 必须是 script、dictionary、function_group、config 或 template' }
  }
}
