import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { takeSendResource, useToast } from '@/composables'
import { t } from '@/i18n'
import { HTTP_METHODS } from '@shared/httpClient'
import { parseToolPageDraft } from '@shared/toolLinks'
import { httpRequest } from '@/ipc'

// 响应查看：发送请求、响应体/响应头展示、「发送到…」与 AI 处理。
export function useHttpResponse({
  method,
  url,
  body,
  headersText,
  timeoutSeconds,
  requestTab,
  bodyDisabled,
  prepareRequest,
  remember,
  applyDraft
}) {
  const { showError, showInfo, showSuccess, showWarning } = useToast()
  const route = useRoute()
  const router = useRouter()

  const sending = ref(false)
  const response = ref(null)
  const responseError = ref('')
  const activeTab = ref('body')
  const pretty = ref(true)
  const sendMenu = ref({ show: false, x: 0, y: 0 })
  const sendResource = ref(null)
  const inlineAiVisible = ref(false)
  const inlineAiText = ref('')

  const responseHint = computed(() => {
    if (sending.value) return t('请求中…')
    if (responseError.value) return t('请求失败')
    if (!response.value) return t('等待请求')
    return `${response.value.contentType || t('未知类型')}`
  })

  const statusClass = computed(() => {
    const status = response.value?.status || 0
    if (status >= 200 && status < 300) return 'is-ok'
    if (status >= 400) return 'is-error'
    return 'is-warn'
  })

  const displayBody = computed(() => {
    if (!response.value) return ''
    const raw = response.value.body || ''
    if (!pretty.value) return raw
    try {
      return JSON.stringify(JSON.parse(raw), null, 2)
    } catch {
      return raw
    }
  })

  const headerEntries = computed(() => Object.entries(response.value?.headers || {}))

  async function send() {
    if (sending.value) return
    if (!url.value.trim()) {
      showWarning(t('请输入请求地址'))
      return
    }
    const prepared = prepareRequest()
    if (!prepared.ok) {
      showError(prepared.error)
      return
    }

    sending.value = true
    responseError.value = ''
    try {
      const result = await httpRequest({
        method: method.value,
        url: prepared.url,
        headers: prepared.headers,
        body: prepared.body,
        timeoutMs: prepared.timeoutSeconds * 1000,
        displayUrl: url.value
      })
      if (result?.success) {
        response.value = result
        activeTab.value = 'body'
        // 历史只保存编辑器里的原始输入（含变量/凭据占位符），不保存环境变量替换后的真实 URL。
        remember({
          method: method.value,
          url: url.value,
          headersText: headersText.value,
          body: body.value,
          timeoutSeconds: timeoutSeconds.value
        })
      } else {
        response.value = null
        responseError.value = result?.error || t('网络请求失败')
      }
    } finally {
      sending.value = false
    }
  }

  function onWorkbenchKeydown(event) {
    if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return
    event.preventDefault()
    send()
  }

  function consumeRouteRequest() {
    const incomingUrl = typeof route.query.url === 'string' ? route.query.url : ''
    if (!incomingUrl) return
    const incomingMethod = typeof route.query.method === 'string' ? route.query.method.toUpperCase() : ''
    url.value = incomingUrl
    if (HTTP_METHODS.includes(incomingMethod)) method.value = incomingMethod
    response.value = null
    responseError.value = ''
    router.replace({ path: route.path })
  }

  function consumeRouteDraft() {
    const raw = typeof route.query.draft === 'string' ? route.query.draft : ''
    if (!raw) return
    const draft = parseToolPageDraft('http', raw)
    const query = { ...route.query }
    delete query.draft
    router.replace({ path: route.path, query })
    if (draft && typeof applyDraft === 'function') applyDraft(draft)
  }

  function consumeSendResource() {
    const incoming = takeSendResource('/http-client')
    if (incoming?.kind === 'text') url.value = incoming.text.trim()
    const incomingBody = takeSendResource('/http-client', 'body')
    if (incomingBody?.kind === 'text') {
      body.value = incomingBody.text
      if (bodyDisabled.value) method.value = 'POST'
      requestTab.value = 'body'
      showInfo(t('已填入请求体'))
    }
  }

  function openSendMenu(event) {
    const text = displayBody.value
    if (!text.trim()) {
      showWarning(t('当前结果没有可发送的数据'))
      return
    }
    sendResource.value = { kind: 'text', title: t('HTTP 响应'), text }
    const rect = event.currentTarget.getBoundingClientRect()
    sendMenu.value = { show: true, x: rect.right - 252, y: rect.bottom + 6 }
  }

  function onSendDone(target) {
    showSuccess(t('已发送到 {name}', { name: t(target.name) }))
  }

  function openInlineAi() {
    const text = displayBody.value
    if (!text.trim()) {
      showWarning(t('响应体为空'))
      return
    }
    inlineAiText.value = text
    inlineAiVisible.value = true
  }

  function applyInlineAi(result) {
    body.value = result
    if (bodyDisabled.value) method.value = 'POST'
    requestTab.value = 'body'
    showSuccess(t('已填入请求体'))
  }

  watch(
    () => [route.query.url, route.query.method],
    () => consumeRouteRequest()
  )

  watch(
    () => route.query.draft,
    () => consumeRouteDraft()
  )

  return {
    sending,
    response,
    responseError,
    activeTab,
    pretty,
    sendMenu,
    sendResource,
    inlineAiVisible,
    inlineAiText,
    responseHint,
    statusClass,
    displayBody,
    headerEntries,
    send,
    onWorkbenchKeydown,
    consumeRouteRequest,
    consumeRouteDraft,
    consumeSendResource,
    openSendMenu,
    onSendDone,
    openInlineAi,
    applyInlineAi
  }
}
