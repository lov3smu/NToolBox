// 数据库页导入/导出/连接迁移/数据传输的组合根：子模块单向依赖，公开 API 与原 useTransfer 保持一致
import { computed } from 'vue'
import { DEFAULT_DATABASE_EXPORT_ROWS } from '@shared/databaseClient'
import { createConnectionTransfer } from './connectionTransfer'
import { createDataTransfer } from './dataTransfer'
import { createExportFlow } from './exportFlow'
import { createImportFlow } from './importFlow'
import { createTransferEngine } from './transferEngine'
import { createTransferObjects } from './transferObjects'
import { createTransferTasks } from './transferTasks'

export function createTransfer(state, api, options: any = {}) {
  const {
    connections,
    connectionTransferDialog,
    dataTransferDialog,
    exportDialog,
    importDialog,
    selectedConnection,
    selectedDatabase
  } = state

  const activeConnections = computed(() => connections.value.filter((conn) => conn.active))
  const exportMaxRows = options.exportMaxRows || computed(() => DEFAULT_DATABASE_EXPORT_ROWS)

  const transferObjects = createTransferObjects({ dataTransferDialog, api, selectedDatabase })
  const transferTasks = createTransferTasks({
    dataTransferDialog,
    api,
    activeConnections,
    clearTransferObjects: transferObjects.clearTransferObjects,
    loadTransferDatabases: transferObjects.loadTransferDatabases,
    loadTransferObjects: transferObjects.loadTransferObjects
  })
  const transferEngine = createTransferEngine({ connections })
  const dataTransfer = createDataTransfer({
    dataTransferDialog,
    api,
    activeConnections,
    selectedConnection,
    options,
    transferObjects,
    transferTasks,
    transferEngine
  })
  const importFlow = createImportFlow({ importDialog, api, options })
  const exportFlow = createExportFlow({ exportDialog, api, options, exportMaxRows })
  const connectionTransfer = createConnectionTransfer({ connectionTransferDialog, connections, api })

  const { openDataTransferDialog, closeDataTransferDialog, swapTransferSides, executeDataTransfer } = dataTransfer
  const {
    loadTransferDatabases,
    loadTransferObjects,
    toggleTransferObject,
    toggleTransferGroup,
    toggleAllTransferObjects,
    applyBulkTransferObjects
  } = transferObjects
  const { saveTransferTask, applyTransferTask, deleteTransferTask, refreshTransferTasks } = transferTasks
  const {
    openImportDialog,
    closeImportDialog,
    selectImportFile,
    pasteImportClipboard,
    getImportMapping,
    setImportMappingColumn,
    getMatchedImportRows,
    executeImport
  } = importFlow
  const { openExportDialog, closeExportDialog, executeExport } = exportFlow
  const {
    openConnectionTransferDialog,
    closeConnectionTransferDialog,
    executeConnectionExport,
    selectConnectionImportFile,
    executeConnectionImport
  } = connectionTransfer

  return {
    activeConnections,
    exportMaxRows,
    openDataTransferDialog,
    closeDataTransferDialog,
    loadTransferDatabases,
    loadTransferObjects,
    toggleTransferObject,
    toggleTransferGroup,
    toggleAllTransferObjects,
    applyBulkTransferObjects,
    swapTransferSides,
    saveTransferTask,
    applyTransferTask,
    deleteTransferTask,
    refreshTransferTasks,
    executeDataTransfer,
    openImportDialog,
    closeImportDialog,
    selectImportFile,
    pasteImportClipboard,
    getImportMapping,
    setImportMappingColumn,
    getMatchedImportRows,
    executeImport,
    openExportDialog,
    closeExportDialog,
    executeExport,
    openConnectionTransferDialog,
    closeConnectionTransferDialog,
    executeConnectionExport,
    selectConnectionImportFile,
    executeConnectionImport
  }
}
