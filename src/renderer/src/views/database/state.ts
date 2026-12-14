import { ref, computed } from 'vue'
import { t } from '@/i18n'
import {
  DEFAULT_DATABASE_PAGE_SIZE,
  DEFAULT_DATABASE_QUERY_LIMIT,
  DEFAULT_DATABASE_REFRESH_INTERVAL
} from '@shared/databaseClient'
import { getEngineCapabilities } from '@shared/databaseEngines'
import { createDefaultConnection } from './connectionDefaults'

export function createState(options: any = {}) {
  const defaultPageSize = options.defaultPageSize || ref(DEFAULT_DATABASE_PAGE_SIZE)
  const refreshInterval = options.refreshInterval || ref(DEFAULT_DATABASE_REFRESH_INTERVAL)
  const defaultReadonly = options.defaultReadonly || ref(false)

  const messageDialog = ref({
    visible: false,
    prompt: false,
    type: 'info',
    title: '',
    message: '',
    inputValue: '',
    resolve: null
  })

  const sqlParamsDialog = ref({
    show: false,
    sql: '',
    params: [],
    resolve: null
  })

  const connections = ref<any[]>([])

  const groups = ref<any[]>([])

  const expandedGroups = ref<any[]>([])

  const expandedConnections = ref<any[]>([])

  const expandedDatabases = ref<any[]>([])

  const openedDatabases = ref<any[]>([])

  const expandedObjectCategories = ref<any[]>([])

  const databaseObjectsMap = ref<Record<string, any>>({})

  const objectCategoryLoading = ref<Record<string, any>>({})

  const tableSchemas = ref<Record<string, any>>({})

  const connectionDatabases = ref<Record<string, any>>({})

  const selectedConnection = ref(null)

  const showCreateDialog = ref(false)

  const showEditDialog = ref(false)

  const showGroupDialog = ref(false)

  const showManageDialog = ref(false)

  const createDialogStep = ref('type')

  const editDialogStep = ref('form')

  const connecting = ref(false)

  const testingNewConn = ref(false)

  const testingEditConn = ref(false)

  const databases = ref<any[]>([])

  const tables = ref<any[]>([])

  const selectedDatabase = ref('')

  const engineCapabilities = computed(() => getEngineCapabilities(selectedConnection.value?.engine))

  const autoLimit = options.autoLimit || ref(true)

  const limitCount = options.limitCount || ref(DEFAULT_DATABASE_QUERY_LIMIT)

  const layoutMode = ref(localStorage.getItem('databaseLayoutMode') || 'two')

  const sidebarWidth = ref(parseInt(localStorage.getItem('databaseSidebarWidth') || '240'))

  const infoPanelWidth = ref(parseInt(localStorage.getItem('databaseInfoPanelWidth') || '280'))

  const isResizingSidebar = ref(false)

  const isResizingInfoPanel = ref(false)

  const limitSettingsDialog = ref({
    show: false,
    tabId: null
  })

  const importDialog = ref({
    show: false,
    tab: null,
    format: 'csv',
    filePath: '',
    headers: [],
    rows: [],
    error: '',
    importing: false
  })

  const exportDialog = ref({
    show: false,
    tab: null,
    format: 'csv',
    scope: 'all',
    includeStructure: false,
    exporting: false,
    reportChartType: 'bar',
    reportLabelField: '',
    reportValueField: '',
    reportIncludeTable: true
  })

  const historyDialog = ref({
    show: false,
    section: 'history',
    keyword: ''
  })

  const userDialog = ref({
    show: false,
    loading: false,
    keyword: '',
    connectionName: '',
    currentUser: '',
    sessionUser: '',
    users: [],
    source: '',
    error: '',
    selected: null,
    grants: [],
    grantsLoading: false,
    grantsError: '',
    actionLoading: false,
    form: {
      mode: '',
      user: '',
      host: '%',
      password: '',
      scope: 'database',
      database: '',
      table: '*',
      privileges: ['SELECT']
    }
  })

  const serverStatusDialog = ref({
    show: false,
    connectionName: '',
    database: '',
    loading: false,
    autoRefresh: true,
    error: '',
    status: null,
    history: [],
    qps: 0,
    slowDelta: 0,
    lastCounters: null,
    slowQueries: [],
    slowLoading: false,
    slowEnabled: true,
    slowReason: '',
    slowError: ''
  })

  const healthDialog = ref({
    show: false,
    connectionName: '',
    database: '',
    databases: [],
    loading: false,
    error: '',
    result: null
  })

  const sqlAuditDialog = ref({
    show: false,
    blocking: false,
    issues: [],
    resolve: null
  })

  const backupDialog = ref({
    show: false,
    loading: false,
    saving: false,
    runningId: '',
    error: '',
    tasks: [],
    defaultDirectory: '',
    form: {
      id: '',
      name: '',
      connection: '',
      database: '',
      table: '',
      format: 'sql',
      mode: 'interval',
      intervalMinutes: 1440,
      time: '03:00',
      maxRows: 100000,
      directory: '',
      enabled: true
    }
  })

  const operationLogDialog = ref({
    show: false,
    loading: false,
    clearing: false,
    error: '',
    connection: '',
    keyword: '',
    entries: []
  })

  const aiDialog = ref({
    show: false,
    tab: null,
    database: '',
    prompt: '',
    loading: false,
    result: '',
    error: ''
  })

  const sessionDialog = ref({
    show: false,
    connectionName: '',
    tab: 'sessions',
    loading: false,
    autoRefresh: false,
    keyword: '',
    command: '',
    activeOnly: true,
    sessions: [],
    selfId: 0,
    version: '',
    transactions: [],
    locks: [],
    waits: [],
    deadlockText: '',
    error: '',
    killingId: 0
  })

  const structureDialog = ref({
    show: false,
    tab: null,
    meta: null,
    loading: false
  })

  const tableDesignerDialog = ref({
    show: false,
    tab: null,
    meta: null,
    loading: false,
    previewing: false,
    applying: false,
    sql: '',
    error: ''
  })

  const erDialog = ref({
    show: false,
    tab: null,
    data: null,
    loading: false
  })

  const resultCompareDialog = ref({
    show: false,
    tab: null
  })

  const explainDialog = ref({
    show: false,
    tab: null,
    result: null,
    loading: false
  })

  const sqlPreviewDialog = ref({
    show: false,
    title: t('待执行的 SQL'),
    sql: ''
  })

  const createTableDialog = ref({
    show: false,
    connectionName: '',
    database: ''
  })

  const schemaDiffDialog = ref({
    show: false,
    connectionName: '',
    database: '',
    targetConnectionName: '',
    targetDatabase: '',
    loading: false,
    result: null,
    error: ''
  })

  const cellViewer = ref({
    show: false,
    field: '',
    columnType: '',
    value: null,
    loading: false,
    byteLength: 0,
    error: '',
    load: null
  })

  const eventDialog = ref({
    show: false,
    tab: 'definition',
    loading: false,
    saving: false,
    connectionName: '',
    database: '',
    name: '',
    definition: '',
    comment: '',
    status: 'ENABLED',
    scheduleType: 'RECURRING',
    starts: '',
    ends: '',
    intervalValue: '',
    intervalField: 'DAY',
    onCompletion: 'PRESERVE',
    error: ''
  })

  const connectionTransferDialog = ref({
    show: false,
    mode: 'export',
    includePasswords: false,
    content: '',
    fileName: '',
    importing: false
  })

  const dataTransferDialog = ref({
    show: false,
    sourceConnection: '',
    sourceDatabase: '',
    targetConnection: '',
    targetDatabase: '',
    sourceDatabases: [],
    targetDatabases: [],
    objects: [],
    selectedObjects: [],
    objectKeyword: '',
    bulkOpen: false,
    bulkText: '',
    loadingDatabases: false,
    loadingObjects: false,
    transferring: false,
    progress: '',
    error: '',
    summary: null,
    contentMode: 'all',
    targetMode: 'append',
    tableNameCase: 'keep',
    columnNameCase: 'keep',
    batchSize: 1000,
    timeoutMode: 'inherit',
    maskPresets: [],
    tasks: [],
    taskKeyword: ''
  })

  const queryHistory = ref<any[]>([])

  const historyTotal = ref(0)

  const historyHasMore = ref(false)

  const historyLoading = ref(false)

  const querySnippets = ref<any[]>([])

  const snippetFolders = ref<any[]>([])

  const tableMeta = ref(null)

  const tableMetaLoading = ref(false)

  const transactionConnections = ref<any[]>([])

  const tabs = ref([{ id: 'object', name: t('对象'), type: 'object', closable: false }])

  const activeTabId = ref('object')

  const lastExecutedSql = ref('')

  const lastExecutedTime = ref(0)

  const selectedObject = ref(null)

  const objectSearchKeyword = ref('')

  const objectTableDetails = ref<any[]>([])

  const tableStructure = ref<any[]>([])

  const viewDefinition = ref('')

  const functionDefinition = ref('')

  const objectDefinition = ref('')

  const tableDDL = ref('')

  const selectedInfoType = ref(null)

  const selectedCategory = ref(null)

  const selectedGroup = ref(null)

  const connectionInfo = ref(null)

  const databaseInfo = ref(null)

  const tableInfo = ref(null)

  const tableInfoMode = ref('info')

  const objectTypeLabel = computed(() => {
    if (!selectedObject.value) return ''
    const typeLabels = {
      database: t('数据库'),
      table: t('表'),
      view: t('视图'),
      function: t('函数'),
      procedure: t('存储过程'),
      trigger: t('触发器'),
      event: t('事件')
    }
    return typeLabels[selectedObject.value.type] || ''
  })

  const filteredTableDetails = computed(() => {
    if (!objectSearchKeyword.value) return objectTableDetails.value
    const keyword = objectSearchKeyword.value.toLowerCase()
    return objectTableDetails.value.filter(
      (table) =>
        table.name.toLowerCase().includes(keyword) || (table.comment && table.comment.toLowerCase().includes(keyword))
    )
  })

  const filteredTableStructure = computed(() => {
    if (!objectSearchKeyword.value) return tableStructure.value
    const keyword = objectSearchKeyword.value.toLowerCase()
    return tableStructure.value.filter(
      (field) =>
        String(field.name || '')
          .toLowerCase()
          .includes(keyword) ||
        String(field.columnType || field.dataType || '')
          .toLowerCase()
          .includes(keyword)
    )
  })

  const contextMenu = ref({
    show: false,
    x: 0,
    y: 0,
    type: '',
    target: null
  })

  const tabContextMenu = ref({
    show: false,
    x: 0,
    y: 0,
    tab: null
  })

  const fieldSortMenu = ref({
    show: false,
    x: 0,
    y: 0,
    tab: null,
    fieldName: null
  })

  const cellFilterMenu = ref({
    show: false,
    x: 0,
    y: 0,
    tab: null,
    fieldName: null,
    value: null
  })

  const draggingConnection = ref(null)

  const dragOverGroup = ref(null)

  const newConnection = ref(createDefaultConnection())

  const editingConnection = ref(null)

  const editingGroup = ref(null)

  const newGroupName = ref('')

  const connectionGroups = computed(() => {
    const groupMap: any = {}
    groups.value.forEach((g) => {
      groupMap[g] = []
    })
    connections.value.forEach((conn) => {
      if (conn.group && groupMap[conn.group]) {
        groupMap[conn.group].push(conn)
      }
    })
    return groups.value.map((g) => ({
      name: g,
      connections: groupMap[g]
    }))
  })

  const ungroupedConnections = computed(() => {
    return connections.value.filter((conn) => !conn.group || !groups.value.includes(conn.group))
  })

  return {
    defaultPageSize,
    refreshInterval,
    defaultReadonly,
    messageDialog,
    sqlParamsDialog,
    connections,
    groups,
    expandedGroups,
    expandedConnections,
    expandedDatabases,
    openedDatabases,
    expandedObjectCategories,
    databaseObjectsMap,
    objectCategoryLoading,
    tableSchemas,
    connectionDatabases,
    selectedConnection,
    showCreateDialog,
    showEditDialog,
    showGroupDialog,
    showManageDialog,
    createDialogStep,
    editDialogStep,
    connecting,
    testingNewConn,
    testingEditConn,
    databases,
    tables,
    selectedDatabase,
    engineCapabilities,
    autoLimit,
    limitCount,
    layoutMode,
    sidebarWidth,
    infoPanelWidth,
    isResizingSidebar,
    isResizingInfoPanel,
    limitSettingsDialog,
    importDialog,
    exportDialog,
    historyDialog,
    userDialog,
    healthDialog,
    sqlAuditDialog,
    backupDialog,
    operationLogDialog,
    aiDialog,
    sessionDialog,
    serverStatusDialog,
    structureDialog,
    tableDesignerDialog,
    erDialog,
    explainDialog,
    resultCompareDialog,
    sqlPreviewDialog,
    createTableDialog,
    schemaDiffDialog,
    cellViewer,
    eventDialog,
    connectionTransferDialog,
    dataTransferDialog,
    queryHistory,
    historyTotal,
    historyHasMore,
    historyLoading,
    querySnippets,
    snippetFolders,
    tableMeta,
    tableMetaLoading,
    transactionConnections,
    tabs,
    activeTabId,
    lastExecutedSql,
    lastExecutedTime,
    selectedObject,
    objectSearchKeyword,
    objectTableDetails,
    tableStructure,
    viewDefinition,
    functionDefinition,
    objectDefinition,
    tableDDL,
    selectedInfoType,
    selectedCategory,
    selectedGroup,
    connectionInfo,
    databaseInfo,
    tableInfo,
    tableInfoMode,
    objectTypeLabel,
    filteredTableDetails,
    filteredTableStructure,
    contextMenu,
    tabContextMenu,
    fieldSortMenu,
    cellFilterMenu,
    draggingConnection,
    dragOverGroup,
    newConnection,
    editingConnection,
    editingGroup,
    newGroupName,
    connectionGroups,
    ungroupedConnections
  }
}
