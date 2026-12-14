import { computed, onUnmounted, ref, watch } from 'vue'
import { useToast } from '@/composables'
import { t } from '@/i18n'
import { HTTP_METHODS, parseHeaderLines } from '@shared/httpClient'
import {
  HTTP_COLLECTION_LIMITS,
  createHttpItemId,
  normalizeHttpRequest,
  substituteHttpVariables
} from '@shared/httpCollections'
import { buildCurlCommand, parseCurlCommand } from '@shared/httpTransfer'
import { DEFAULT_HEADERS, clampTimeout, loadDraft, persistDraft } from './httpClientUtils'

// 请求编辑：草稿字段、参数校验、cURL 导入与保存请求。
export function useHttpComposer({ activeEnvironment, clientState, persistState, targetCollectionId }) {
  const { showInfo, showSuccess, showWarning } = useToast()

  const draft = loadDraft()
  const method = ref(HTTP_METHODS.includes(draft?.method) ? draft.method : 'GET')
  const url = ref(typeof draft?.url === 'string' ? draft.url : '')
  const headersText = ref(typeof draft?.headersText === 'string' ? draft.headersText : DEFAULT_HEADERS)
  const body = ref(typeof draft?.body === 'string' ? draft.body : '')
  const timeoutSeconds = ref(clampTimeout(draft?.timeoutSeconds))
  const requestTab = ref('headers')
  const requestName = ref('')
  const saveOpen = ref(false)
  const curlOpen = ref(false)
  const curlText = ref('')

  const bodyDisabled = computed(() => method.value === 'GET' || method.value === 'HEAD')

  const methodOptions = computed(() => HTTP_METHODS.map((item) => ({ value: item, label: item })))

  const requestHeaderCount = computed(
    () =>
      headersText.value
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith('#') && line.includes(':')).length
  )

  const optionsHint = computed(() =>
    requestTab.value === 'headers' ? t('请求头每行一条，格式为「名称: 值」') : t('可选，支持 JSON、表单或纯文本')
  )

  const curlCommand = computed(() =>
    buildCurlCommand(
      {
        method: method.value,
        url: url.value.trim(),
        headersText: headersText.value,
        body: bodyDisabled.value ? '' : body.value,
        timeoutSeconds: clampTimeout(timeoutSeconds.value)
      },
      { variables: activeEnvironment.value?.variables || {} }
    )
  )

  let draftTimer = null

  function flushDraft() {
    persistDraft({
      method: method.value,
      url: url.value,
      headersText: headersText.value,
      body: body.value,
      timeoutSeconds: timeoutSeconds.value
    })
  }

  watch([method, url, headersText, body, timeoutSeconds], () => {
    clearTimeout(draftTimer)
    draftTimer = setTimeout(flushDraft, 400)
  })

  function applyHistory(entry) {
    method.value = entry.method
    url.value = entry.url
    if (typeof entry.headersText === 'string') headersText.value = entry.headersText
    if (typeof entry.body === 'string') body.value = entry.body
    if (entry.timeoutSeconds !== undefined) timeoutSeconds.value = clampTimeout(entry.timeoutSeconds)
    requestName.value = ''
  }

  function ensureDefaultCollection() {
    const selected = clientState.value.collections.find((collection) => collection.id === targetCollectionId.value)
    if (selected) return selected
    const first = clientState.value.collections[0]
    if (first) {
      targetCollectionId.value = first.id
      return first
    }
    const collection = { id: createHttpItemId('col'), name: t('常用请求'), requests: [] }
    clientState.value.collections.push(collection)
    targetCollectionId.value = collection.id
    return collection
  }

  function saveRequest() {
    if (!url.value.trim()) {
      showWarning(t('请输入请求地址'))
      return
    }
    if (headersText.value.length > HTTP_COLLECTION_LIMITS.headersLength) {
      showWarning(t('请求头过长，最多保存 {p0} 字符', { p0: HTTP_COLLECTION_LIMITS.headersLength }))
      return
    }
    if (body.value.length > HTTP_COLLECTION_LIMITS.bodyLength) {
      showWarning(t('请求体过长，最多保存 {p0} 字符', { p0: HTTP_COLLECTION_LIMITS.bodyLength }))
      return
    }
    const collection = ensureDefaultCollection()
    const draftRequest = normalizeHttpRequest({
      name: requestName.value.trim() || url.value.trim(),
      method: method.value,
      url: url.value.trim(),
      headersText: headersText.value,
      body: body.value,
      timeoutSeconds: timeoutSeconds.value
    })
    if (!draftRequest) {
      showWarning(t('请输入请求地址'))
      return
    }
    const saved = { ...draftRequest }
    delete saved.id
    const existing = collection.requests.find((request) => request.name === saved.name)
    if (existing) {
      Object.assign(existing, saved)
    } else {
      if (collection.requests.length >= HTTP_COLLECTION_LIMITS.requestsPerCollection) {
        showWarning(t('每个集合最多保存 {p0} 个请求', { p0: HTTP_COLLECTION_LIMITS.requestsPerCollection }))
        return
      }
      collection.requests.push({ id: createHttpItemId('req'), ...saved })
    }
    persistState()
    saveOpen.value = false
    showSuccess(t('已保存到「{p0}」', { p0: collection.name }))
  }

  function loadRequest(collection, saved) {
    method.value = saved.method
    url.value = saved.url
    headersText.value = saved.headersText
    body.value = saved.body
    timeoutSeconds.value = saved.timeoutSeconds
    requestName.value = saved.name
    targetCollectionId.value = collection.id
    requestTab.value = bodyDisabled.value ? 'headers' : requestTab.value
  }

  function openCurlImport() {
    curlText.value = ''
    curlOpen.value = true
  }

  function closeCurlImport() {
    curlOpen.value = false
  }

  function applyCurlImport() {
    const result = parseCurlCommand(curlText.value)
    if (!result.ok) {
      showWarning(t(result.error))
      return
    }
    method.value = result.request.method
    url.value = result.request.url
    headersText.value = result.request.headersText
    body.value = result.request.body
    timeoutSeconds.value = result.request.timeoutSeconds
    requestName.value = result.request.name
    if (bodyDisabled.value) requestTab.value = 'headers'
    else if (body.value) requestTab.value = 'body'
    curlOpen.value = false
    if (result.warnings.length) {
      showInfo(t('部分参数未识别：{p0}', { p0: result.warnings.join(' ') }))
    } else {
      showSuccess(t('已导入 cURL 命令'))
    }
  }

  function applyDraft(draft) {
    if (!draft || typeof draft !== 'object') return
    const incomingMethod = typeof draft.method === 'string' ? draft.method.toUpperCase() : ''
    if (HTTP_METHODS.includes(incomingMethod)) method.value = incomingMethod
    if (typeof draft.url === 'string') url.value = draft.url
    if (typeof draft.headersText === 'string') headersText.value = draft.headersText
    if (typeof draft.body === 'string') body.value = draft.body
    if (typeof draft.name === 'string') requestName.value = draft.name
    requestTab.value = bodyDisabled.value || !body.value ? 'headers' : 'body'
    showSuccess(t('已载入工具页草稿'))
  }

  function prepareRequest() {
    const variables = activeEnvironment.value?.variables || {}
    const urlResult = substituteHttpVariables(url.value.trim(), variables)
    const headersResult = substituteHttpVariables(headersText.value, variables)
    const bodyResult = substituteHttpVariables(body.value, variables)
    const missing = [...new Set([...urlResult.missing, ...headersResult.missing, ...bodyResult.missing])]
    if (missing.length) {
      return { ok: false, error: t('缺少环境变量：{p0}', { p0: missing.join('、') }) }
    }
    const parsed = parseHeaderLines(headersResult.value)
    if (!parsed.ok) {
      return {
        ok: false,
        error: parsed.error === 'headers-too-many' ? t('请求头数量过多') : t('请求头格式无效，应为「名称: 值」')
      }
    }
    return {
      ok: true,
      url: urlResult.value,
      headers: parsed.headers,
      body: bodyDisabled.value ? '' : bodyResult.value,
      timeoutSeconds: clampTimeout(timeoutSeconds.value)
    }
  }

  onUnmounted(() => {
    clearTimeout(draftTimer)
  })

  return {
    method,
    url,
    headersText,
    body,
    timeoutSeconds,
    requestTab,
    requestName,
    saveOpen,
    curlOpen,
    curlText,
    bodyDisabled,
    methodOptions,
    requestHeaderCount,
    optionsHint,
    curlCommand,
    applyDraft,
    prepareRequest,
    applyHistory,
    saveRequest,
    loadRequest,
    openCurlImport,
    closeCurlImport,
    applyCurlImport
  }
}
