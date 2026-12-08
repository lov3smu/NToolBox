import { computed, onUnmounted, ref, watch } from 'vue'
import { useToast } from '@/composables'
import { t } from '@/i18n'
import {
  HTTP_COLLECTION_LIMITS,
  createHttpItemId,
  findHttpEnvironment,
  formatHttpEnvironmentLines,
  normalizeHttpClientState,
  parseHttpEnvironmentLines
} from '@shared/httpCollections'
import {
  buildOpenApiDocument,
  buildPostmanDocument,
  mergeHttpTransferState,
  parseHttpImportText,
  summarizeHttpTransfer
} from '@shared/httpTransfer'
import { httpHistorySave, httpStateLoad, httpStateSave, platform, profilesActiveEnvironment } from '@/ipc'
import {
  STATE_KEY,
  downloadJson,
  hasHttpState,
  loadLegacyClientState,
  loadLegacyHistory,
  removeLegacyKeys
} from './httpClientUtils'
import { toIpcPayload } from '@shared/ipcPayload'

// 工作区：集合、环境、导入导出，以及桌面端数据库/浏览器 localStorage 的持久化。
export function useHttpWorkspace({ history, markHistoryReady }) {
  const { showInfo, showSuccess, showWarning } = useToast()
  const isDesktop = platform !== 'web'

  const sideTab = ref('collections')
  const clientState = ref(normalizeHttpClientState(null))
  const statePersistFailed = ref(false)
  let stateReady = false
  let stateSaveTimer = null
  const environmentName = ref('')
  const variablesText = ref('')
  const environmentLineError = ref('')
  const newCollectionName = ref('')
  const targetCollectionId = ref('')
  const deletingCollection = ref(null)
  const importPicker = ref(null)
  const importPreview = ref(null)

  const activeEnvironment = computed(() =>
    findHttpEnvironment(clientState.value, clientState.value.activeEnvironmentId)
  )

  const environmentOptions = computed(() => [
    { value: '', label: t('无环境') },
    ...clientState.value.environments.map((environment) => ({ value: environment.id, label: environment.name }))
  ])

  const envPanelHint = computed(() => t('每行一条 KEY=VALUE；{{secret:别名}} 由主进程在发送前替换'))

  const collectionOptions = computed(() => [
    { value: '', label: t('默认集合') },
    ...clientState.value.collections.map((collection) => ({ value: collection.id, label: collection.name }))
  ])

  const importMessage = computed(() => {
    const preview = importPreview.value
    if (!preview) return ''
    const counts = summarizeHttpTransfer(preview.parsed)
    const formatLabel =
      preview.parsed.format === 'ntoolbox'
        ? t('NToolBox 备份')
        : preview.parsed.format === 'postman'
          ? 'Postman'
          : 'OpenAPI'
    const lines = [
      t('将加载「{p0}」（{p1}）：{p2} 个集合、{p3} 个请求、{p4} 个环境。导入内容会追加到现有工作区。', {
        p0: preview.fileName,
        p1: formatLabel,
        p2: counts.collections,
        p3: counts.requests,
        p4: counts.environments
      })
    ]
    if (counts.errors) lines.push(t('有 {p0} 个请求无法解析，将被跳过。', { p0: counts.errors }))
    return lines.join(' ')
  })

  async function loadHttpWorkspace() {
    if (!isDesktop) {
      clientState.value = loadLegacyClientState()
      history.value = loadLegacyHistory()
      stateReady = true
      markHistoryReady()
      return
    }

    const result = await httpStateLoad()
    let state = result?.success ? normalizeHttpClientState(result.state) : normalizeHttpClientState(null)
    let list = result?.success && Array.isArray(result.history) ? result.history : []
    let migrated = result?.success === true

    if (!hasHttpState(state)) {
      const legacyState = loadLegacyClientState()
      if (hasHttpState(legacyState)) {
        state = legacyState
        migrated = (await httpStateSave(toIpcPayload(state))) && migrated
      }
    }

    if (!list.length) {
      const legacyHistory = loadLegacyHistory()
      if (legacyHistory.length) {
        list = legacyHistory
        migrated = (await httpHistorySave(toIpcPayload(list))) && migrated
      }
    }

    clientState.value = state
    history.value = list
    stateReady = true
    markHistoryReady()
    if (migrated) removeLegacyKeys()
  }

  function persistState() {
    if (!stateReady) return
    if (!isDesktop) {
      try {
        localStorage.setItem(STATE_KEY, JSON.stringify(clientState.value))
        statePersistFailed.value = false
      } catch {
        statePersistFailed.value = true
      }
      return
    }
    clearTimeout(stateSaveTimer)
    stateSaveTimer = setTimeout(async () => {
      stateSaveTimer = null
      const ok = await httpStateSave(toIpcPayload(clientState.value))
      if (!ok) statePersistFailed.value = true
      else statePersistFailed.value = false
    }, 200)
  }

  function setActiveEnvironment(id) {
    clientState.value.activeEnvironmentId = typeof id === 'string' ? id : ''
    persistState()
  }

  watch(
    activeEnvironment,
    (environment) => {
      environmentName.value = environment?.name || ''
      variablesText.value = environment ? formatHttpEnvironmentLines(environment.variables) : ''
      environmentLineError.value = ''
    },
    { immediate: true }
  )

  watch([environmentName, variablesText], () => {
    const environment = activeEnvironment.value
    if (!environment) return
    const name = environmentName.value.trim()
    if (name) environment.name = name.slice(0, HTTP_COLLECTION_LIMITS.nameLength)
    const parsed = parseHttpEnvironmentLines(variablesText.value)
    if (parsed.ok) {
      environment.variables = parsed.variables
      environmentLineError.value = ''
    } else {
      environmentLineError.value = t('第 {p0} 行格式无效，应为 KEY=VALUE', { p0: parsed.errors.join('、') })
    }
    persistState()
  })

  function addEnvironment() {
    if (clientState.value.environments.length >= HTTP_COLLECTION_LIMITS.environments) {
      showWarning(t('最多保存 {p0} 个环境', { p0: HTTP_COLLECTION_LIMITS.environments }))
      return
    }
    const environment = {
      id: createHttpItemId('env'),
      name: t('环境 {p0}', { p0: clientState.value.environments.length + 1 }),
      variables: {}
    }
    clientState.value.environments.push(environment)
    clientState.value.activeEnvironmentId = environment.id
    sideTab.value = 'environment'
    persistState()
  }

  function removeEnvironment() {
    const environment = activeEnvironment.value
    if (!environment) return
    clientState.value.environments = clientState.value.environments.filter((item) => item.id !== environment.id)
    clientState.value.activeEnvironmentId = ''
    persistState()
    showInfo(t('已删除环境「{p0}」', { p0: environment.name }))
  }

  async function importProjectEnvironment() {
    const result = await profilesActiveEnvironment()
    if (!result?.success) {
      showWarning(result?.error || t('导入项目环境失败'))
      return
    }
    const environment = result.environment
    if (!environment) {
      showWarning(t('当前项目还没有可用环境，请先在项目与环境页面配置'))
      return
    }
    const name = (result.project?.name ? `${result.project.name} · ${environment.name}` : environment.name).slice(
      0,
      HTTP_COLLECTION_LIMITS.nameLength
    )
    let local = clientState.value.environments.find((item) => item.name === name)
    if (local) {
      local.variables = { ...environment.variables }
    } else {
      if (clientState.value.environments.length >= HTTP_COLLECTION_LIMITS.environments) {
        showWarning(t('最多保存 {p0} 个环境', { p0: HTTP_COLLECTION_LIMITS.environments }))
        return
      }
      local = { id: createHttpItemId('env'), name, variables: { ...environment.variables } }
      clientState.value.environments.push(local)
    }
    clientState.value.activeEnvironmentId = local.id
    sideTab.value = 'environment'
    persistState()
    showSuccess(t('已导入项目环境：{p0}', { p0: name }))
  }

  function createCollection() {
    const name = newCollectionName.value.trim()
    if (!name) return
    if (clientState.value.collections.some((collection) => collection.name === name)) {
      showWarning(t('已存在同名集合'))
      return
    }
    if (clientState.value.collections.length >= HTTP_COLLECTION_LIMITS.collections) {
      showWarning(t('最多保存 {p0} 个集合', { p0: HTTP_COLLECTION_LIMITS.collections }))
      return
    }
    const collection = {
      id: createHttpItemId('col'),
      name: name.slice(0, HTTP_COLLECTION_LIMITS.nameLength),
      requests: []
    }
    clientState.value.collections.push(collection)
    targetCollectionId.value = collection.id
    newCollectionName.value = ''
    persistState()
  }

  function requestRemoveCollection(collection) {
    deletingCollection.value = collection
  }

  function confirmRemoveCollection() {
    const collection = deletingCollection.value
    if (!collection) return
    clientState.value.collections = clientState.value.collections.filter((item) => item.id !== collection.id)
    if (targetCollectionId.value === collection.id) targetCollectionId.value = ''
    deletingCollection.value = null
    persistState()
    showInfo(t('已删除集合「{p0}」', { p0: collection.name }))
  }

  function removeRequest(collection, saved) {
    collection.requests = collection.requests.filter((request) => request.id !== saved.id)
    persistState()
    showInfo(t('已删除请求「{p0}」', { p0: saved.name }))
  }

  function exportHttpData() {
    downloadJson(
      {
        type: 'ntoolbox-http-client',
        exportedAt: new Date().toISOString(),
        state: clientState.value,
        history: history.value
      },
      `ntoolbox-http-${Date.now()}.json`
    )
    showSuccess(t('已导出 HTTP 数据'))
  }

  function exportPostman() {
    if (!clientState.value.collections.length) {
      showWarning(t('还没有可导出的集合'))
      return
    }
    downloadJson(buildPostmanDocument(clientState.value.collections), `ntoolbox-postman-${Date.now()}.json`)
    showSuccess(t('已导出 Postman 集合'))
  }

  function exportOpenApi() {
    if (!clientState.value.collections.length) {
      showWarning(t('还没有可导出的集合'))
      return
    }
    const document = buildOpenApiDocument(clientState.value.collections)
    downloadJson(document, `ntoolbox-openapi-${Date.now()}.json`)
    const count = Object.values(document.paths as Record<string, any>).reduce(
      (total, pathItem) => total + Object.keys(pathItem).length,
      0
    )
    showSuccess(t('已导出 {p0} 个接口的 OpenAPI 文档', { p0: count }))
  }

  function triggerImport() {
    importPicker.value?.reset?.()
    importPicker.value?.click?.()
  }

  async function onImportFile(event) {
    const file = event.target?.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 2 * 1024 * 1024) {
      showWarning(t('文件过大，最多 2 MB'))
      return
    }
    let text
    try {
      text = await file.text()
    } catch {
      showWarning(t('读取文件失败'))
      return
    }
    const parsed = parseHttpImportText(text)
    if (!parsed.ok) {
      showWarning(t(parsed.error))
      return
    }
    importPreview.value = { fileName: file.name, parsed }
  }

  function confirmImport() {
    const preview = importPreview.value
    importPreview.value = null
    if (!preview) return
    const merged = mergeHttpTransferState(clientState.value, preview.parsed)
    clientState.value = merged.state
    persistState()
    if (!merged.addedCollections && !merged.addedEnvironments) {
      showWarning(t('没有可导入的新内容（可能已达数量上限）'))
      return
    }
    showSuccess(t('已导入 {p0} 个集合、{p1} 个请求', { p0: merged.addedCollections, p1: merged.addedRequests }))
  }

  onUnmounted(() => {
    clearTimeout(stateSaveTimer)
    if (isDesktop && stateReady) void httpStateSave(toIpcPayload(clientState.value))
  })

  return {
    sideTab,
    clientState,
    statePersistFailed,
    environmentName,
    variablesText,
    environmentLineError,
    newCollectionName,
    targetCollectionId,
    deletingCollection,
    importPicker,
    importPreview,
    activeEnvironment,
    environmentOptions,
    envPanelHint,
    collectionOptions,
    importMessage,
    loadHttpWorkspace,
    persistState,
    setActiveEnvironment,
    addEnvironment,
    removeEnvironment,
    importProjectEnvironment,
    createCollection,
    requestRemoveCollection,
    confirmRemoveCollection,
    removeRequest,
    exportHttpData,
    exportPostman,
    exportOpenApi,
    triggerImport,
    onImportFile,
    confirmImport
  }
}
