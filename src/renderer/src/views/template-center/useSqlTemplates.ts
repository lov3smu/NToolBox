import { computed, reactive, ref, watch } from 'vue'
import {
  activityRecord,
  dbToolsState,
  sqlTemplateExport,
  sqlTemplateImport,
  sqlTemplateInfer,
  sqlTemplateLearn,
  sqlTemplateRemove,
  sqlTemplateSetStatus,
  sqlTemplatesList
} from '@/ipc'
import { sendResourceTo, useToast } from '@/composables'
import { SQL_TEMPLATE_ENGINE_NAMES, fillSqlTemplate, matchSqlTemplateKeyword } from '@shared/sqlTemplates'
import { t } from '@/i18n'

// 团队 SQL 模板：列表/筛选、变量与智能填充、历史版本、导入导出与脚本学习
export function useSqlTemplates() {
  const { showError, showSuccess, showWarning } = useToast()

  const sqlTemplates = ref<any[]>([])
  const sqlLoaded = ref(false)
  const sqlQuery = ref('')
  const sqlStatus = ref('all')
  const sqlActiveId = ref('')
  const sqlVariableValues = reactive({})
  const removeSqlVisible = ref(false)
  const removeSqlTarget = ref(null)

  async function loadSqlTemplates() {
    const list = await sqlTemplatesList()
    if (Array.isArray(list)) {
      sqlTemplates.value = list
      sqlLoaded.value = true
    }
  }

  const filteredSqlTemplates = computed(() => {
    const keyword = sqlQuery.value.trim()
    return sqlTemplates.value.filter((item) => {
      if (sqlStatus.value !== 'all' && item.status !== sqlStatus.value) return false
      return matchSqlTemplateKeyword(item, keyword)
    })
  })

  const activeSqlTemplate = computed(() => {
    const current = sqlTemplates.value.find((item) => item.id === sqlActiveId.value)
    return current || filteredSqlTemplates.value[0] || null
  })

  const sqlVariableNames = computed(() => {
    const template = activeSqlTemplate.value
    return Array.isArray(template?.variables) ? template.variables : []
  })

  const filledSql = computed(() => fillSqlTemplate(activeSqlTemplate.value, sqlVariableValues).sql)

  const sqlMenuItems = computed(() => {
    const template = activeSqlTemplate.value
    if (!template) return []
    const items: any[] = []
    if (template.status === 'active') items.push({ key: 'draft', label: t('停用'), icon: 'eye-off' })
    items.push({ key: 'remove', label: t('删除'), icon: 'trash', danger: true })
    return items
  })

  function onSqlMenuSelect(item) {
    const template = activeSqlTemplate.value
    if (!template) return
    if (item.key === 'draft') toggleSqlStatus(template, 'draft')
    else if (item.key === 'remove') requestRemoveSqlTemplate(template)
  }

  watch(
    () => activeSqlTemplate.value?.id,
    () => {
      for (const name of Object.keys(sqlVariableValues)) delete sqlVariableValues[name]
      intentText.value = ''
      historyOpen.value = false
      historyVersion.value = 0
    }
  )

  async function toggleSqlStatus(template, status) {
    const result = await sqlTemplateSetStatus(template.id, status)
    if (!result?.success) {
      showError(result?.error || t('操作失败'))
      return
    }
    const index = sqlTemplates.value.findIndex((item) => item.id === template.id)
    if (index !== -1) sqlTemplates.value[index] = { ...sqlTemplates.value[index], ...result.template }
    showSuccess(status === 'active' ? t('模板已启用') : t('模板已停用'))
  }

  function requestRemoveSqlTemplate(template) {
    removeSqlTarget.value = template
    removeSqlVisible.value = true
  }

  async function removeSqlConfirmed() {
    const target = removeSqlTarget.value
    removeSqlVisible.value = false
    if (!target) return
    const result = await sqlTemplateRemove(target.id)
    if (!result?.success) {
      showError(result?.error || t('删除失败'))
      return
    }
    sqlTemplates.value = sqlTemplates.value.filter((item) => item.id !== target.id)
    removeSqlTarget.value = null
    showSuccess(t('模板已删除'))
  }

  function sendSqlTemplate(targetPath = '/database') {
    const template = activeSqlTemplate.value
    if (!template) return
    if (template.status !== 'active') {
      showWarning(t('草稿模板需先启用'))
      return
    }
    const sent = sendResourceTo({ kind: 'text', text: filledSql.value, title: template.name }, targetPath, 'sql')
    if (!sent) {
      showError(t('该模板暂不支持发送'))
      return
    }
    activityRecord({
      kind: 'template',
      title: template.name,
      body: t(targetPath === '/database' ? '数据库客户端' : 'SQL 脚本生成器'),
      refId: template.id,
      route: `/template-center?mode=sql&template=${encodeURIComponent(template.id)}`
    })
  }

  const intentText = ref('')
  const intentLoading = ref(false)
  const historyOpen = ref(false)
  const historyVersion = ref(0)

  const historyPreview = computed(() => {
    const entry = (activeSqlTemplate.value?.history || []).find((item) => item.version === historyVersion.value)
    return entry ? entry.body : ''
  })

  async function inferValues() {
    const template = activeSqlTemplate.value
    if (!template) return
    if (!intentText.value.trim()) {
      showWarning(t('请先描述需求'))
      return
    }
    intentLoading.value = true
    try {
      const result = await sqlTemplateInfer({ templateId: template.id, intent: intentText.value })
      if (!result?.success) {
        showError(result?.error || t('智能填充失败'))
        return
      }
      let filled = 0
      for (const [key, value] of Object.entries(result.values || {})) {
        if (!sqlVariableNames.value.includes(key)) continue
        sqlVariableValues[key] = value
        filled += 1
      }
      if (filled) showSuccess(t('已填充 {p0} 个变量', { p0: filled }))
      else showWarning(t('没有可填充的变量'))
    } finally {
      intentLoading.value = false
    }
  }

  async function exportSqlTemplatesAll() {
    const result = await sqlTemplateExport()
    if (result?.canceled) return
    if (!result?.success) {
      showError(result?.error || t('导出失败'))
      return
    }
    showSuccess(t('已导出 {p0} 个模板', { p0: result.count }))
  }

  async function importSqlTemplatesFromFile() {
    const result = await sqlTemplateImport()
    if (result?.canceled) return
    if (!result?.success && !result?.imported) {
      showError(result?.error || t('导入失败'))
      return
    }
    await loadSqlTemplates()
    const skipped = result.skipped ? t('，跳过 {p0} 个重复模板', { p0: result.skipped }) : ''
    showSuccess(t('已导入 {p0} 个模板{p1}', { p0: result.imported || 0, p1: skipped }))
  }

  const learnOpen = ref(false)
  const learnSource = ref('text')
  const learnText = ref('')
  const learnFilePath = ref('')
  const learnName = ref('')
  const learnTags = ref('')
  const learnEngine = ref('any')
  const learnOperateType = ref('PUBLISH')
  const learnHistoryId = ref('')
  const learnLoading = ref(false)
  const learnError = ref('')
  const historyItems = ref<any[]>([])
  const historyLoaded = ref(false)

  const engineOptions = Object.entries(SQL_TEMPLATE_ENGINE_NAMES).map(([value, name]) => ({ value, label: t(name) }))

  function openLearnDialog() {
    learnOpen.value = true
    if (learnSource.value === 'history' && !historyLoaded.value) loadHistoryItems()
  }

  function switchLearnSource(source) {
    learnSource.value = source
    learnError.value = ''
    if (source === 'history' && !historyLoaded.value) loadHistoryItems()
  }

  async function loadHistoryItems() {
    const state = await dbToolsState()
    const items = state?.history?.items
    if (Array.isArray(items)) {
      historyItems.value = items.filter((item) => item && typeof item.sql === 'string' && item.sql.trim())
      historyLoaded.value = true
    }
  }

  async function submitLearn() {
    learnError.value = ''
    const payload: any = {
      name: learnName.value.trim(),
      tags: learnTags.value.trim() || undefined,
      engine: learnEngine.value,
      operateType: learnOperateType.value
    }
    if (learnSource.value === 'text') {
      if (!learnText.value.trim()) {
        learnError.value = t('请粘贴要学习的 SQL')
        return
      }
      payload.text = learnText.value
    } else if (learnSource.value === 'script') {
      if (!learnFilePath.value.trim()) {
        learnError.value = t('请填写脚本文件路径')
        return
      }
      payload.filePath = learnFilePath.value.trim()
    } else {
      const entry = historyItems.value.find((item) => item.id === learnHistoryId.value)
      if (!entry) {
        learnError.value = t('请选择一条查询历史')
        return
      }
      payload.text = entry.sql
    }
    learnLoading.value = true
    try {
      const result = await sqlTemplateLearn(payload)
      if (!result?.success) {
        learnError.value =
          result?.code === 'duplicate'
            ? t('已存在相似模板「{p0}」', { p0: result.duplicate?.name || '' })
            : result?.error || t('学习失败')
        return
      }
      sqlStatus.value = 'all'
      sqlQuery.value = ''
      await loadSqlTemplates()
      sqlActiveId.value = result.template.id
      learnOpen.value = false
      learnText.value = ''
      learnHistoryId.value = ''
      learnName.value = ''
      learnTags.value = ''
      showSuccess(t('已生成草稿模板，确认后启用'))
    } finally {
      learnLoading.value = false
    }
  }

  return {
    sqlTemplates,
    sqlLoaded,
    sqlQuery,
    sqlStatus,
    sqlActiveId,
    sqlVariableValues,
    removeSqlVisible,
    removeSqlTarget,
    loadSqlTemplates,
    filteredSqlTemplates,
    activeSqlTemplate,
    sqlVariableNames,
    filledSql,
    sqlMenuItems,
    onSqlMenuSelect,
    toggleSqlStatus,
    requestRemoveSqlTemplate,
    removeSqlConfirmed,
    sendSqlTemplate,
    intentText,
    intentLoading,
    historyOpen,
    historyVersion,
    historyPreview,
    inferValues,
    exportSqlTemplatesAll,
    importSqlTemplatesFromFile,
    learnOpen,
    learnSource,
    learnText,
    learnFilePath,
    learnName,
    learnTags,
    learnEngine,
    learnOperateType,
    learnHistoryId,
    learnLoading,
    learnError,
    historyItems,
    engineOptions,
    openLearnDialog,
    switchLearnSource,
    submitLearn
  }
}
