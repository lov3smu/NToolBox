import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { pluginsList } from '@/ipc'
import { t } from '@/i18n'
import { MODE_NAMES } from './templateCenterData'
import { useBuiltinTemplates } from './useBuiltinTemplates'
import { useEmailTemplates } from './useEmailTemplates'
import { useSqlTemplates } from './useSqlTemplates'
import { useTemplateMode } from './useTemplateMode'

// 模板中心编排：组合三种模板模式，处理跨模式的搜索/提示、深链同步与生命周期
export function useTemplateCenter() {
  const route = useRoute()
  const router = useRouter()

  const builtin = useBuiltinTemplates()
  const sql = useSqlTemplates()
  const email = useEmailTemplates()
  const { mode, currentModeName, applyMode, switchMode } = useTemplateMode({
    route,
    router,
    sqlLoaded: sql.sqlLoaded,
    loadSqlTemplates: sql.loadSqlTemplates,
    ensureEmailReady: email.ensureEmailReady,
    flushEmailLocalDraft: email.flushEmailLocalDraft
  })

  const { categories, plugins, templates, query, category, activeId, filteredTemplates } = builtin
  const { sqlTemplates, sqlLoaded, sqlQuery, sqlStatus, sqlActiveId, filteredSqlTemplates, loadSqlTemplates } = sql
  const {
    emailTemplates,
    emailQuery,
    emailDraft,
    filteredEmailTemplates,
    ensureEmailReady,
    flushEmailLocalDraft,
    selectEmailTemplate
  } = email

  const searchQuery = computed({
    get() {
      if (mode.value === 'sql') return sqlQuery.value
      if (mode.value === 'email') return emailQuery.value
      return query.value
    },
    set(value) {
      if (mode.value === 'sql') sqlQuery.value = value
      else if (mode.value === 'email') emailQuery.value = value
      else query.value = value
    }
  })

  const searchPlaceholder = computed(() => {
    if (mode.value === 'sql') return t('搜索模板名称、标签或 SQL')
    if (mode.value === 'email') return t('搜索模板名称、标题、收件人或正文')
    return t('搜索模板名称、标签或内容')
  })

  const headerHint = computed(() => {
    if (mode.value === 'sql') {
      return t('{p0} 个模板 · 变量填充后复制或发送到数据库', { p0: filteredSqlTemplates.value.length })
    }
    if (mode.value === 'email') {
      return t('{p0} 个模板 · 保存后通过邮件 MCP 发送', { p0: filteredEmailTemplates.value.length })
    }
    return t('{p0} 个模板 · 选择后复制或发送到对应工具', { p0: filteredTemplates.value.length })
  })

  async function applyRouteDeepLink() {
    const templateId = typeof route.query.template === 'string' ? route.query.template : ''
    if (!templateId) return
    if (templates.value.some((item) => item.id === templateId)) {
      applyMode('builtin')
      category.value = 'all'
      query.value = ''
      activeId.value = templateId
      return
    }
    if (!sqlLoaded.value) await loadSqlTemplates()
    if (sqlTemplates.value.some((item) => item.id === templateId)) {
      applyMode('sql')
      sqlStatus.value = 'all'
      sqlQuery.value = ''
      sqlActiveId.value = templateId
      return
    }
    await ensureEmailReady()
    if (!emailTemplates.value.some((item) => item.id === templateId)) return
    applyMode('email')
    if (emailDraft.value.id !== templateId) {
      selectEmailTemplate(emailTemplates.value.find((item) => item.id === templateId))
    }
  }

  onMounted(async () => {
    const initialMode = typeof route.query.mode === 'string' && MODE_NAMES[route.query.mode] ? route.query.mode : ''
    if (initialMode) applyMode(initialMode)
    await applyRouteDeepLink()
    const list = await pluginsList()
    if (Array.isArray(list)) {
      plugins.value = list
      // 插件模板在挂载后才可见，需在列表就绪后再匹配一次深链
      await applyRouteDeepLink()
    }
  })

  watch(
    () => route.query.template,
    () => {
      applyRouteDeepLink()
    }
  )

  watch(
    () => route.query.mode,
    (value) => {
      const next = typeof value === 'string' && MODE_NAMES[value] ? value : ''
      if (next) applyMode(next)
    }
  )

  onBeforeUnmount(() => {
    flushEmailLocalDraft()
  })

  return {
    mode,
    currentModeName,
    switchMode,
    searchQuery,
    searchPlaceholder,
    headerHint,
    categories,
    category,
    activeId,
    filteredTemplates,
    activeTemplate: builtin.activeTemplate,
    activeTarget: builtin.activeTarget,
    variableValues: builtin.variableValues,
    variableNames: builtin.variableNames,
    filledContent: builtin.filledContent,
    markdownPreview: builtin.markdownPreview,
    builtinPreviewHtml: builtin.builtinPreviewHtml,
    sendTemplate: builtin.sendTemplate,
    sqlStatus,
    sqlActiveId,
    sqlVariableValues: sql.sqlVariableValues,
    filteredSqlTemplates,
    activeSqlTemplate: sql.activeSqlTemplate,
    sqlVariableNames: sql.sqlVariableNames,
    filledSql: sql.filledSql,
    sqlMenuItems: sql.sqlMenuItems,
    onSqlMenuSelect: sql.onSqlMenuSelect,
    toggleSqlStatus: sql.toggleSqlStatus,
    sendSqlTemplate: sql.sendSqlTemplate,
    intentText: sql.intentText,
    intentLoading: sql.intentLoading,
    historyOpen: sql.historyOpen,
    historyVersion: sql.historyVersion,
    historyPreview: sql.historyPreview,
    inferValues: sql.inferValues,
    exportSqlTemplatesAll: sql.exportSqlTemplatesAll,
    importSqlTemplatesFromFile: sql.importSqlTemplatesFromFile,
    removeSqlVisible: sql.removeSqlVisible,
    removeSqlTarget: sql.removeSqlTarget,
    removeSqlConfirmed: sql.removeSqlConfirmed,
    learnOpen: sql.learnOpen,
    learnSource: sql.learnSource,
    learnText: sql.learnText,
    learnFilePath: sql.learnFilePath,
    learnName: sql.learnName,
    learnTags: sql.learnTags,
    learnEngine: sql.learnEngine,
    learnOperateType: sql.learnOperateType,
    learnHistoryId: sql.learnHistoryId,
    learnLoading: sql.learnLoading,
    learnError: sql.learnError,
    historyItems: sql.historyItems,
    engineOptions: sql.engineOptions,
    openLearnDialog: sql.openLearnDialog,
    switchLearnSource: sql.switchLearnSource,
    submitLearn: sql.submitLearn,
    emailDraft,
    filteredEmailTemplates,
    selectEmailTemplate,
    emailPane: email.emailPane,
    emailDirty: email.emailDirty,
    removeEmailVisible: email.removeEmailVisible,
    removeEmailConfirmed: email.removeEmailConfirmed,
    saveEmailDraft: email.saveEmailDraft,
    emailDraftSupport: email.emailDraftSupport,
    emailSending: email.emailSending,
    emailDrafting: email.emailDrafting,
    saveEmailToDrafts: email.saveEmailToDrafts,
    emailSendSupport: email.emailSendSupport,
    openSendEmail: email.openSendEmail,
    emailVariableNames: email.emailVariableNames,
    emailVariableValues: email.emailVariableValues,
    emailFilled: email.emailFilled,
    emailPreviewHtml: email.emailPreviewHtml,
    emailPreviewText: email.emailPreviewText,
    sendEmailVisible: email.sendEmailVisible,
    sendEmailSummary: email.sendEmailSummary,
    sendEmailConfirmed: email.sendEmailConfirmed,
    startNewEmailTemplate: email.startNewEmailTemplate
  }
}
