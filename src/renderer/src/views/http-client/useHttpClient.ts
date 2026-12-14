import { computed, onMounted } from 'vue'
import { VARIABLE_SAMPLE } from './httpClientUtils'
import { useHttpComposer } from './useHttpComposer'
import { useHttpHistory } from './useHttpHistory'
import { useHttpResponse } from './useHttpResponse'
import { useHttpWorkspace } from './useHttpWorkspace'

// HTTP 工作台入口：组合工作区、请求编辑、历史与响应面板，并负责挂载时的初始加载。
// 依赖方向：history → workspace → composer → response，页面只解构模板绑定。
export function useHttpClient() {
  const historyStore = useHttpHistory()
  const workspace = useHttpWorkspace({
    history: historyStore.history,
    markHistoryReady: historyStore.markReady
  })
  const composer = useHttpComposer({
    activeEnvironment: workspace.activeEnvironment,
    clientState: workspace.clientState,
    persistState: workspace.persistState,
    targetCollectionId: workspace.targetCollectionId
  })
  const responder = useHttpResponse({
    method: composer.method,
    url: composer.url,
    body: composer.body,
    headersText: composer.headersText,
    timeoutSeconds: composer.timeoutSeconds,
    requestTab: composer.requestTab,
    bodyDisabled: composer.bodyDisabled,
    prepareRequest: composer.prepareRequest,
    remember: historyStore.remember,
    applyDraft: composer.applyDraft
  })

  const storageWarning = computed(() => workspace.statePersistFailed.value || historyStore.historyPersistFailed.value)

  onMounted(async () => {
    await workspace.loadHttpWorkspace()
    responder.consumeRouteRequest()
    responder.consumeRouteDraft()
    responder.consumeSendResource()
  })

  return {
    VARIABLE_SAMPLE,
    storageWarning,
    // 工作区（集合 / 环境 / 导入导出）
    sideTab: workspace.sideTab,
    clientState: workspace.clientState,
    newCollectionName: workspace.newCollectionName,
    targetCollectionId: workspace.targetCollectionId,
    deletingCollection: workspace.deletingCollection,
    importPicker: workspace.importPicker,
    importPreview: workspace.importPreview,
    importMessage: workspace.importMessage,
    activeEnvironment: workspace.activeEnvironment,
    environmentOptions: workspace.environmentOptions,
    environmentName: workspace.environmentName,
    environmentLineError: workspace.environmentLineError,
    variablesText: workspace.variablesText,
    envPanelHint: workspace.envPanelHint,
    collectionOptions: workspace.collectionOptions,
    createCollection: workspace.createCollection,
    exportPostman: workspace.exportPostman,
    exportOpenApi: workspace.exportOpenApi,
    exportHttpData: workspace.exportHttpData,
    triggerImport: workspace.triggerImport,
    onImportFile: workspace.onImportFile,
    confirmImport: workspace.confirmImport,
    setActiveEnvironment: workspace.setActiveEnvironment,
    addEnvironment: workspace.addEnvironment,
    removeEnvironment: workspace.removeEnvironment,
    importProjectEnvironment: workspace.importProjectEnvironment,
    requestRemoveCollection: workspace.requestRemoveCollection,
    confirmRemoveCollection: workspace.confirmRemoveCollection,
    removeRequest: workspace.removeRequest,
    // 历史
    history: historyStore.history,
    clearHistory: historyStore.clearHistory,
    // 请求编辑
    method: composer.method,
    methodOptions: composer.methodOptions,
    url: composer.url,
    timeoutSeconds: composer.timeoutSeconds,
    headersText: composer.headersText,
    body: composer.body,
    bodyDisabled: composer.bodyDisabled,
    requestTab: composer.requestTab,
    requestHeaderCount: composer.requestHeaderCount,
    optionsHint: composer.optionsHint,
    requestName: composer.requestName,
    saveOpen: composer.saveOpen,
    curlOpen: composer.curlOpen,
    curlText: composer.curlText,
    curlCommand: composer.curlCommand,
    saveRequest: composer.saveRequest,
    loadRequest: composer.loadRequest,
    applyHistory: composer.applyHistory,
    openCurlImport: composer.openCurlImport,
    closeCurlImport: composer.closeCurlImport,
    applyCurlImport: composer.applyCurlImport,
    // 响应
    sending: responder.sending,
    response: responder.response,
    responseError: responder.responseError,
    responseHint: responder.responseHint,
    statusClass: responder.statusClass,
    displayBody: responder.displayBody,
    headerEntries: responder.headerEntries,
    activeTab: responder.activeTab,
    pretty: responder.pretty,
    sendMenu: responder.sendMenu,
    sendResource: responder.sendResource,
    inlineAiVisible: responder.inlineAiVisible,
    inlineAiText: responder.inlineAiText,
    send: responder.send,
    onWorkbenchKeydown: responder.onWorkbenchKeydown,
    openSendMenu: responder.openSendMenu,
    onSendDone: responder.onSendDone,
    openInlineAi: responder.openInlineAi,
    applyInlineAi: responder.applyInlineAi
  }
}
