import { computed, reactive, ref, watch } from 'vue'
import {
  activityRecord,
  draftList,
  draftRemove,
  draftSave,
  emailTemplateDraftSupport,
  emailTemplateRemove,
  emailTemplateSave,
  emailTemplateSaveDraft,
  emailTemplateSend,
  emailTemplateSendSupport,
  emailTemplatesList
} from '@/ipc'
import { useToast } from '@/composables'
import {
  EMAIL_TEMPLATE_LIMITS,
  emailTemplateVariables,
  fillEmailTemplate,
  formatEmailRecipients,
  matchEmailTemplateKeyword,
  parseEmailRecipients
} from '@shared/emailTemplates'
import { t } from '@/i18n'
import { debouncedRef } from './debouncedRef'

// 邮件模板：草稿编辑/本地暂存、变量预览、保存、存草稿与发送
export function useEmailTemplates() {
  const { showError, showSuccess, showWarning } = useToast()

  const EMAIL_DRAFT_KIND = 'template-email'
  const emailTemplates = ref<any[]>([])
  const emailLoaded = ref(false)
  const emailQuery = ref('')
  const emailSending = ref(false)
  const emailDrafting = ref(false)
  const emailDraftSupport = ref({ available: false, tool: '' })
  const emailSendSupport = ref({ available: false, tool: '' })
  const emailDraft = ref(blankEmailDraft())
  const emailVariableValues = reactive({})
  const emailSavedSnapshot = ref(emailSnapshot(emailDraft.value))
  const emailLocalDrafts = reactive({})
  const emailPane = ref('edit')
  const removeEmailVisible = ref(false)
  const sendEmailVisible = ref(false)

  function blankEmailDraft() {
    return { id: '', name: '', subject: '', format: 'text', body: '', to: '', cc: '' }
  }

  function emailSnapshot(draft) {
    return JSON.stringify([draft.name, draft.subject, draft.format, draft.body, draft.to, draft.cc])
  }

  const emailDirty = computed(() => emailSnapshot(emailDraft.value) !== emailSavedSnapshot.value)

  const filteredEmailTemplates = computed(() => {
    const keyword = emailQuery.value.trim()
    return emailTemplates.value.filter((item) => matchEmailTemplateKeyword(item, keyword))
  })

  const emailVariableNames = computed(() => emailTemplateVariables(emailDraft.value))

  const emailFilled = computed(() => fillEmailTemplate(emailDraft.value, emailVariableValues))

  const emailPreviewText = computed(() => emailFilled.value.body || t('（正文为空）'))

  const previewEmailBody = debouncedRef(() => emailFilled.value.body)

  const emailPreviewHtml = computed(() => {
    const body = previewEmailBody.value || ''
    return `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:12px;font-family:system-ui,-apple-system,sans-serif;font-size:14px;line-height:1.6;color:#1f2937;background:#fff;word-break:break-word}a{color:#2563eb}img{max-width:100%}</style></head><body>${body}</body></html>`
  })

  const sendEmailSummary = computed(() => {
    const to = parseEmailRecipients(emailDraft.value.to).recipients.length
    const cc = parseEmailRecipients(emailDraft.value.cc).recipients.length
    return t('将发送「{p0}」给 {p1} 位收件人、{p2} 位抄送人。', {
      p0: emailFilled.value.subject || emailDraft.value.subject,
      p1: to,
      p2: cc
    })
  })

  function clearEmailVariables() {
    for (const key of Object.keys(emailVariableValues)) delete emailVariableValues[key]
  }

  function emailDraftKey(id) {
    return id || '__new__'
  }

  function serializeEmailLocalDraft() {
    return JSON.stringify({ draft: { ...emailDraft.value }, vars: { ...emailVariableValues } })
  }

  function parseEmailLocalDraft(content) {
    try {
      const data = JSON.parse(content)
      return data && typeof data === 'object' && data.draft && typeof data.draft === 'object' ? data : null
    } catch {
      return null
    }
  }

  async function loadEmailLocalDrafts() {
    const page = await draftList(EMAIL_DRAFT_KIND, { limit: 200 })
    const items = Array.isArray(page?.items) ? page.items : []
    for (const item of items) {
      const data = parseEmailLocalDraft(item.content)
      if (data) emailLocalDrafts[item.id] = data
    }
  }

  let emailDraftTimer = null

  function flushEmailLocalDraft() {
    clearTimeout(emailDraftTimer)
    emailDraftTimer = null
    if (!emailLoaded.value) return
    const blank = !emailDraft.value.id && emailSnapshot(emailDraft.value) === emailSnapshot(blankEmailDraft())
    const clean =
      emailSnapshot(emailDraft.value) === emailSavedSnapshot.value && !Object.keys(emailVariableValues).length
    if (blank || clean) return
    const key = emailDraftKey(emailDraft.value.id)
    emailLocalDrafts[key] = { draft: { ...emailDraft.value }, vars: { ...emailVariableValues } }
    draftSave(EMAIL_DRAFT_KIND, {
      id: key,
      title: emailDraft.value.name || emailDraft.value.subject || '',
      content: serializeEmailLocalDraft()
    })
  }

  watch(
    [emailDraft, emailVariableValues],
    () => {
      if (!emailLoaded.value) return
      clearTimeout(emailDraftTimer)
      emailDraftTimer = setTimeout(flushEmailLocalDraft, 500)
    },
    { deep: true }
  )

  function applyEmailTemplate(template) {
    const source = template || blankEmailDraft()
    emailDraft.value = {
      id: source.id || '',
      name: source.name || '',
      subject: source.subject || '',
      format: source.format === 'html' ? 'html' : 'text',
      body: source.body || '',
      to: formatEmailRecipients(source.to),
      cc: formatEmailRecipients(source.cc)
    }
    emailSavedSnapshot.value = emailSnapshot(emailDraft.value)
    clearEmailVariables()
    const local = emailLocalDrafts[emailDraftKey(emailDraft.value.id)]
    if (!local?.draft) return false
    const candidate = {
      ...blankEmailDraft(),
      ...local.draft,
      id: emailDraft.value.id,
      format: local.draft.format === 'html' ? 'html' : 'text'
    }
    const vars = local.vars && typeof local.vars === 'object' ? local.vars : {}
    const sameDraft = emailSnapshot(candidate) === emailSnapshot(emailDraft.value)
    const sameVars = JSON.stringify(vars) === JSON.stringify({ ...emailVariableValues })
    if (sameDraft && sameVars) return false
    emailDraft.value = candidate
    for (const [key, value] of Object.entries(vars)) {
      if (typeof value === 'string') emailVariableValues[key] = value
    }
    return true
  }

  async function refreshEmailSupport() {
    const [draft, send] = await Promise.all([emailTemplateDraftSupport(), emailTemplateSendSupport()])
    emailDraftSupport.value = {
      available: Boolean(draft && draft.available === true),
      tool: draft && draft.available === true && typeof draft.tool === 'string' ? draft.tool : ''
    }
    emailSendSupport.value = {
      available: Boolean(send && send.available === true),
      tool: send && send.available === true && typeof send.tool === 'string' ? send.tool : ''
    }
  }

  let emailReadyPromise = null

  function ensureEmailReady() {
    if (!emailReadyPromise) emailReadyPromise = initEmail()
    return emailReadyPromise
  }

  async function initEmail() {
    await Promise.all([loadEmailLocalDrafts(), refreshEmailSupport()])
    await reloadEmailTemplates()
    emailLoaded.value = true
    applyEmailTemplate(emailTemplates.value[0] || null)
  }

  async function reloadEmailTemplates() {
    const list = await emailTemplatesList()
    if (Array.isArray(list)) emailTemplates.value = list
  }

  function selectEmailTemplate(template) {
    if (!template || template.id === emailDraft.value.id) return
    flushEmailLocalDraft()
    applyEmailTemplate(template)
    emailPane.value = 'edit'
  }

  function startNewEmailTemplate() {
    if (!emailDraft.value.id && !emailDirty.value) return
    flushEmailLocalDraft()
    delete (emailLocalDrafts as any).__new__
    draftRemove(EMAIL_DRAFT_KIND, '__new__')
    applyEmailTemplate(null)
    emailPane.value = 'edit'
  }

  function collectEmailRecipients() {
    const to = parseEmailRecipients(emailDraft.value.to)
    const cc = parseEmailRecipients(emailDraft.value.cc)
    const invalid = [...to.invalid, ...cc.invalid]
    if (invalid.length) {
      showError(t('存在无效的邮箱地址：{p0}', { p0: invalid.join('、') }))
      return null
    }
    if (to.overflow || cc.overflow) {
      showWarning(t('收件人与抄送地址合计不能超过 {p0} 个', { p0: EMAIL_TEMPLATE_LIMITS.recipients }))
      return null
    }
    return { to: to.recipients, cc: cc.recipients }
  }

  async function saveEmailDraft() {
    const recipients = collectEmailRecipients()
    if (!recipients) return
    const draft = emailDraft.value
    const result = await emailTemplateSave({
      id: draft.id || undefined,
      name: draft.name,
      subject: draft.subject,
      format: draft.format,
      body: draft.body,
      to: recipients.to,
      cc: recipients.cc
    })
    if (!result?.success) {
      showError(result?.error || t('保存失败'))
      return
    }
    const saved = result.template
    emailDraft.value = {
      ...emailDraft.value,
      id: saved.id,
      name: saved.name,
      to: formatEmailRecipients(saved.to),
      cc: formatEmailRecipients(saved.cc)
    }
    emailSavedSnapshot.value = emailSnapshot(emailDraft.value)
    await reloadEmailTemplates()
    showSuccess(t('邮件模板已保存'))
  }

  async function removeEmailConfirmed() {
    removeEmailVisible.value = false
    const id = emailDraft.value.id
    if (!id) return
    const result = await emailTemplateRemove(id)
    if (!result?.success) {
      showError(result?.error || t('删除失败'))
      return
    }
    delete emailLocalDrafts[id]
    draftRemove(EMAIL_DRAFT_KIND, id)
    await reloadEmailTemplates()
    applyEmailTemplate(emailTemplates.value[0] || null)
    showSuccess(t('邮件模板已删除'))
  }

  function emailSendCheck({ requireVariables = true } = {}) {
    const recipients = collectEmailRecipients()
    if (!recipients) return { ok: false }
    const draft = emailDraft.value
    if (!recipients.to.length) return { ok: false, error: t('请至少填写一个收件人') }
    if (!draft.subject.trim()) return { ok: false, error: t('请填写邮件标题') }
    if (/[\r\n]/.test(draft.subject)) return { ok: false, error: t('邮件标题不能包含换行') }
    if (!draft.body.trim()) return { ok: false, error: t('请填写邮件正文') }
    const missing = emailFilled.value.missing
    if (requireVariables && missing.length) {
      return { ok: false, error: t('还有未填写的变量：{p0}', { p0: missing.join('、') }) }
    }
    return { ok: true, to: recipients.to, cc: recipients.cc }
  }

  function openSendEmail() {
    if (!emailSendSupport.value.available) {
      showError(t('未检测到发送工具（如 send_email），「发送」不可用'))
      return
    }
    const check = emailSendCheck()
    if (!check.ok) {
      if (check.error) showError(check.error)
      return
    }
    sendEmailVisible.value = true
  }

  async function sendEmailConfirmed() {
    sendEmailVisible.value = false
    const check = emailSendCheck()
    if (!check.ok) {
      if (check.error) showError(check.error)
      return
    }
    emailSending.value = true
    try {
      const result = await emailTemplateSend({
        id: emailDraft.value.id,
        subject: emailFilled.value.subject,
        body: emailFilled.value.body,
        format: emailDraft.value.format,
        to: check.to,
        cc: check.cc
      })
      if (!result?.success) {
        showError(result?.error || t('发送失败'))
        return
      }
      showSuccess(t('已通过 {p0} 发送', { p0: result.tool || 'MCP' }))
      activityRecord({
        kind: 'template',
        title: emailDraft.value.name || emailFilled.value.subject,
        body: t('邮件模板'),
        refId: emailDraft.value.id,
        route: emailDraft.value.id
          ? `/template-center?mode=email&template=${encodeURIComponent(emailDraft.value.id)}`
          : '/template-center?mode=email'
      })
    } finally {
      emailSending.value = false
    }
  }

  async function saveEmailToDrafts() {
    if (!emailDraftSupport.value.available) {
      showWarning(t('当前邮件 MCP 未提供草稿工具（如 save_draft），请在 设置 → 连接器 更换或升级支持草稿的邮件连接器'))
      return
    }
    const check = emailSendCheck({ requireVariables: false })
    if (!check.ok) {
      if (check.error) showError(check.error)
      return
    }
    emailDrafting.value = true
    try {
      const result = await emailTemplateSaveDraft({
        id: emailDraft.value.id,
        subject: emailFilled.value.subject,
        body: emailFilled.value.body,
        format: emailDraft.value.format,
        to: check.to,
        cc: check.cc
      })
      if (!result?.success) {
        showError(result?.error || t('保存邮件草稿失败'))
        refreshEmailSupport()
        return
      }
      showSuccess(t('已存入草稿箱（{p0}）', { p0: result.tool || 'MCP' }))
    } finally {
      emailDrafting.value = false
    }
  }

  return {
    emailTemplates,
    emailLoaded,
    emailQuery,
    emailDraft,
    emailDirty,
    emailPane,
    emailSending,
    emailDrafting,
    emailDraftSupport,
    emailSendSupport,
    emailVariableValues,
    emailVariableNames,
    emailFilled,
    emailPreviewHtml,
    emailPreviewText,
    filteredEmailTemplates,
    removeEmailVisible,
    sendEmailVisible,
    sendEmailSummary,
    ensureEmailReady,
    flushEmailLocalDraft,
    selectEmailTemplate,
    startNewEmailTemplate,
    saveEmailDraft,
    saveEmailToDrafts,
    removeEmailConfirmed,
    openSendEmail,
    sendEmailConfirmed
  }
}
