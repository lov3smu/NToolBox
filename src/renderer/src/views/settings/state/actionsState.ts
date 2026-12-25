import { computed, nextTick } from 'vue'
import {
  configExport,
  configImportApply,
  configImportPick,
  networkTest,
  reloadConfig,
  returnToApp,
  selectDirectory,
  selectFile,
  windowClose,
  windowMinimize,
  windowToggleMaximize
} from '@/ipc'
import { openUpdateCenter } from '@/composables'
import { isHttpUrl } from '@shared/network'
import { t } from '@/i18n'

const CONFIG_IMPORT_ERROR_MESSAGES = {
  format: '文件格式无效，不是可识别的 NToolBox 配置文件',
  type: '文件类型不匹配，不是 NToolBox 配置导出文件',
  version: '配置文件版本不受支持，请升级应用后重试',
  config: '配置文件内容缺失',
  size: '配置文件过大，无法导入',
  read: '读取配置文件失败'
}

export function createActionsState(deps) {
  const {
    configDrag,
    configImportConfirm,
    configTransferBusy,
    databaseListRef,
    databases,
    basePath,
    flushAutoSave,
    networkTestResult,
    networkTesting,
    networkTestUrl,
    scriptTypeListRef,
    scriptTypes,
    showError,
    showSuccess,
    textEditApp
  } = deps

  const configImportMessage = computed(() => {
    const summary = configImportConfirm.value.summary
    if (!summary) return ''
    return t(
      '将覆盖当前配置：模型服务商 {providers} 个、数据库连接 {connections} 个、MCP 连接器 {mcpServers} 个、快捷键 {shortcuts} 项。导出文件不含密钥与密码；同机导入时匹配连接的已保存密码会保留。',
      { ...summary }
    )
  })

  function isDragEnabled(list) {
    return configDrag.value.enabled && configDrag.value.list === list
  }

  function isDragging(list, index) {
    return configDrag.value.list === list && configDrag.value.from === index
  }

  function isDragOver(list, index) {
    const state = configDrag.value
    return state.list === list && state.from >= 0 && state.over === index && state.from !== index
  }

  function enableConfigDrag(list) {
    configDrag.value.list = list
    configDrag.value.enabled = true
  }

  function startConfigDrag(list, index, event) {
    if (!isDragEnabled(list)) {
      event.preventDefault()
      return
    }
    configDrag.value.from = index
    configDrag.value.over = index
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('text/plain', String(index))
    }
  }

  function overConfigDrag(list, index) {
    if (configDrag.value.list !== list || configDrag.value.from < 0) return
    configDrag.value.over = index
  }

  function dropConfigDrag(list) {
    const state = configDrag.value
    if (state.list !== list || state.from < 0) return
    const items = list === 'database' ? databases.value : scriptTypes.value
    if (state.over >= 0 && state.over < items.length && state.from !== state.over) {
      const [moved] = items.splice(state.from, 1)
      items.splice(state.over, 0, moved)
    }
    endConfigDrag(list)
  }

  function endConfigDrag(list) {
    if (configDrag.value.list !== list) return
    configDrag.value = { list: '', enabled: false, from: -1, over: -1 }
  }

  async function addDatabase() {
    databases.value.push({ name: '', error: false })
    await nextTick()
    if (databaseListRef.value) {
      const items = databaseListRef.value.querySelectorAll('.config-item')
      const lastItem = items[items.length - 1]
      if (lastItem) {
        const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true
        lastItem.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' })
        const input = lastItem.querySelector('input')
        if (input) input.focus()
      }
    }
  }

  function removeDatabase(index) {
    databases.value.splice(index, 1)
  }

  async function addScriptType() {
    scriptTypes.value.push({ name: '', description: '', error: false })
    await nextTick()
    if (scriptTypeListRef.value) {
      const items = scriptTypeListRef.value.querySelectorAll('.config-item')
      const lastItem = items[items.length - 1]
      if (lastItem) {
        const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true
        lastItem.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' })
        const input = lastItem.querySelector('input')
        if (input) input.focus()
      }
    }
  }

  function removeScriptType(index) {
    scriptTypes.value.splice(index, 1)
  }

  async function selectDir() {
    const path = await selectDirectory()
    if (path) basePath.value = path
  }

  async function selectEditor() {
    const path = await selectFile()
    if (path) textEditApp.value = path
  }

  async function runNetworkTest() {
    const saved = await flushAutoSave(true, 'network')
    if (!saved) return
    const url = networkTestUrl.value.trim()
    if (!isHttpUrl(url)) {
      showError(t('请输入有效的 http(s) 地址'))
      return
    }
    networkTesting.value = true
    networkTestResult.value = null
    try {
      const result = await networkTest(url)
      networkTestResult.value = result.ok
        ? {
            ok: true,
            message: t('连接成功（HTTP {status}，{elapsed}ms）', { status: result.status, elapsed: result.elapsedMs })
          }
        : {
            ok: false,
            message: result.error || t('请求失败（HTTP {status}）', { status: result.status })
          }
    } finally {
      networkTesting.value = false
    }
  }

  function minimizeWindow() {
    windowMinimize()
  }
  function toggleMaximizeWindow() {
    windowToggleMaximize()
  }

  async function closeWindow() {
    await flushAutoSave(true)
    windowClose()
  }

  async function leaveSettings() {
    await flushAutoSave(true)
    returnToApp()
  }

  async function exportSettingsConfig() {
    if (configTransferBusy.value) return
    configTransferBusy.value = true
    try {
      await flushAutoSave(true)
      const result = await configExport()
      if (result?.canceled) return
      if (!result?.success) {
        showError(result?.error || t('导出配置失败'))
        return
      }
      showSuccess(t('配置已导出到 {path}', { path: result.filePath }), 3000)
    } finally {
      configTransferBusy.value = false
    }
  }

  async function pickSettingsConfigImport() {
    if (configTransferBusy.value) return
    configTransferBusy.value = true
    try {
      const result = await configImportPick()
      if (result?.canceled) return
      if (!result?.success) {
        showError(t(CONFIG_IMPORT_ERROR_MESSAGES[result?.code] || '导入配置失败'))
        return
      }
      configImportConfirm.value = { visible: true, config: result.config, summary: result.summary }
    } finally {
      configTransferBusy.value = false
    }
  }

  function cancelSettingsConfigImport() {
    configImportConfirm.value = { visible: false, config: null, summary: null }
  }

  async function confirmSettingsConfigImport() {
    const imported = configImportConfirm.value.config
    configImportConfirm.value = { visible: false, config: null, summary: null }
    if (!imported || configTransferBusy.value) return
    configTransferBusy.value = true
    try {
      await flushAutoSave(true)
      const success = await configImportApply(imported)
      if (!success) {
        showError(t('导入配置失败'))
        return
      }
      await reloadConfig()
      showSuccess(t('配置已导入，设置窗口即将刷新'))
      setTimeout(() => window.location.reload(), 800)
    } finally {
      configTransferBusy.value = false
    }
  }

  async function checkUpdate() {
    await openUpdateCenter()
  }

  return {
    configImportMessage,
    isDragEnabled,
    isDragging,
    isDragOver,
    enableConfigDrag,
    startConfigDrag,
    overConfigDrag,
    dropConfigDrag,
    endConfigDrag,
    addDatabase,
    removeDatabase,
    addScriptType,
    removeScriptType,
    selectDir,
    selectEditor,
    runNetworkTest,
    minimizeWindow,
    toggleMaximizeWindow,
    closeWindow,
    leaveSettings,
    exportSettingsConfig,
    pickSettingsConfigImport,
    cancelSettingsConfigImport,
    confirmSettingsConfigImport,
    checkUpdate
  }
}
