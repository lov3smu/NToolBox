import { computed, onMounted, onUnmounted, watch } from 'vue'
import {
  normalizeDatabaseExportDelimiter,
  normalizeDatabaseExportEncoding,
  normalizeDatabaseExportRows,
  normalizeDatabaseHistoryLimit,
  normalizeDatabaseImportEncoding,
  normalizeDatabasePageSize,
  normalizeDatabaseQueryLimit,
  normalizeDatabaseRefreshInterval,
  normalizeDatabaseTransferBatchSize
} from '@shared/databaseClient'
import { setCellDisplayOptions } from './cellFormat'
import { DEFAULT_SHORTCUT_ACTIONS } from '@shared/shortcutActions'
import { createState } from './state'
import { createMessages } from './useMessages'
import { createLayout } from './useLayout'
import { createMenus } from './useMenus'
import { createSidebar } from './useSidebar'
import { createTabs } from './useTabs'
import { createPagination } from './usePagination'
import { createFormat } from './useFormat'
import { createObjects } from './useObjects'
import { createEventEditor } from './useEventEditor'
import { createConnections } from './useConnections'
import { createConnectionActions } from './useConnectionActions'
import { createGroups } from './useGroups'
import { createDatabaseOps } from './useDatabaseOps'
import { createTableOps } from './useTableOps'
import { createTransfer } from './useTransfer'
import { createAdvanced } from './useAdvanced'
import { createSessions } from './useSessions'
import { createInstanceStatus } from './useInstanceStatus'
import { createHealthCheck } from './useHealthCheck'
import { createSqlAudit } from './useSqlAudit'
import { createBackupTasks } from './useBackupTasks'
import { createOperationLog } from './useOperationLog'

export function useDatabase(appConfig) {
  const state = createState({
    defaultPageSize: computed(() => normalizeDatabasePageSize(appConfig?.value?.database?.page_size)),
    refreshInterval: computed(() => normalizeDatabaseRefreshInterval(appConfig?.value?.database?.refresh_interval)),
    autoLimit: computed(() => appConfig?.value?.database?.query_auto_limit !== false),
    limitCount: computed(() => normalizeDatabaseQueryLimit(appConfig?.value?.database?.query_limit_rows)),
    defaultReadonly: computed(() => appConfig?.value?.database?.default_readonly === true)
  })
  const api: any = {}
  const transferBatchSize = computed(() =>
    normalizeDatabaseTransferBatchSize(appConfig?.value?.database?.transfer_batch_size)
  )
  const queryHistoryLimit = computed(() => normalizeDatabaseHistoryLimit(appConfig?.value?.database?.history_limit))
  const runShortcut = computed(
    () => appConfig?.value?.app?.shortcuts?.database_run || DEFAULT_SHORTCUT_ACTIONS.database_run
  )
  const stopOnError = computed(() => appConfig?.value?.database?.stop_on_error === true)

  const databaseConfig = () => appConfig?.value?.database || {}

  function applyDisplayOptions() {
    setCellDisplayOptions({
      nullText: databaseConfig().null_text,
      dateFormat: databaseConfig().date_format
    })
  }

  applyDisplayOptions()
  watch(() => [appConfig?.value?.database?.null_text, appConfig?.value?.database?.date_format], applyDisplayOptions)

  Object.assign(
    api,
    createMessages(state),
    createLayout(state),
    createMenus(state, api),
    createSidebar(state, api),
    createTabs(state, api, { runShortcut, stopOnError }),
    createPagination(state, api),
    createFormat(state, api),
    createObjects(state, api),
    createEventEditor(state, api),
    createConnections(state, api),
    createConnectionActions(state, api),
    createGroups(state, api),
    createDatabaseOps(state, api),
    createTableOps(state, api, {
      exactCount: computed(() => appConfig?.value?.database?.exact_count === true)
    }),
    createTransfer(state, api, {
      defaultBatchSize: transferBatchSize,
      exportMaxRows: computed(() => normalizeDatabaseExportRows(appConfig?.value?.database?.export_default_rows)),
      exportDelimiter: computed(() => normalizeDatabaseExportDelimiter(appConfig?.value?.database?.export_delimiter)),
      exportEncoding: computed(() => normalizeDatabaseExportEncoding(appConfig?.value?.database?.export_encoding)),
      exportHeader: computed(() => appConfig?.value?.database?.export_header !== false),
      importEncoding: computed(() => normalizeDatabaseImportEncoding(appConfig?.value?.database?.import_encoding)),
      importTransaction: computed(() => appConfig?.value?.database?.import_transaction !== false)
    }),
    createSessions(state, api),
    createInstanceStatus(state, api, {
      pausePollingHidden: computed(() => appConfig?.value?.database?.pause_polling_hidden !== false)
    }),
    createHealthCheck(state, api),
    createSqlAudit(state),
    createBackupTasks(state, api),
    createOperationLog(state, api),
    createAdvanced(state, api, { historyLimit: queryHistoryLimit })
  )

  function saveStateBeforeUnload() {
    api.saveTabs()
    api.saveSidebarWorkspace()
  }

  onMounted(async () => {
    window.addEventListener('keydown', api.handleKeyDown)
    window.addEventListener('click', api.hideMenus)
    window.addEventListener('beforeunload', saveStateBeforeUnload)
    await api.loadConnections()
    await api.restoreSidebarWorkspace()
    await api.restoreTabs()
  })

  onUnmounted(() => {
    window.removeEventListener('keydown', api.handleKeyDown)
    window.removeEventListener('click', api.hideMenus)
    window.removeEventListener('beforeunload', saveStateBeforeUnload)
    api.saveTabs()
    api.saveSidebarWorkspace()
  })

  async function connectSavedConnection(name) {
    const target = String(name || '').trim()
    if (!target) return false
    await api.loadConnections()
    const conn = state.connections.value.find((item) => item.name === target)
    if (!conn) return false
    api.selectConnection(conn)
    if (!conn.active) await api.connectToDatabase()
    return true
  }

  return { ...state, ...api, connectSavedConnection }
}
