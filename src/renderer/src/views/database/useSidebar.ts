import { onBeforeUnmount, watch } from 'vue'
import { t } from '@/i18n'
import { dbQueryDatabases, dbQueryObjects, dbQueryTables } from '@/ipc'
import { logError } from '@/utils/log'

const CATEGORY_OBJECT_TYPES = {
  functions: 'function',
  procedures: 'procedure',
  triggers: 'trigger',
  events: 'event'
}

const WORKSPACE_STORAGE_KEY = 'ntoolbox-db-workspace'
const WORKSPACE_CATEGORY_TYPES = ['tables', 'views', 'functions', 'procedures', 'triggers', 'events']

export function createSidebar(state, api) {
  const {
    connectionDatabases,
    connections,
    contextMenu,
    databaseObjectsMap,
    dragOverGroup,
    draggingConnection,
    expandedConnections,
    expandedDatabases,
    expandedGroups,
    expandedObjectCategories,
    groups,
    objectCategoryLoading,
    openedDatabases,
    selectedCategory,
    selectedConnection,
    selectedDatabase,
    selectedInfoType,
    selectedObject
  } = state

  function onDragStartConnection(conn) {
    draggingConnection.value = conn.name
  }

  function onDragEndConnection() {
    draggingConnection.value = null
    dragOverGroup.value = null
  }

  function onDragOverGroup(groupName) {
    if (draggingConnection.value) {
      dragOverGroup.value = groupName
    }
  }

  function onDragLeaveGroup() {
    dragOverGroup.value = null
  }

  async function onDropToGroup(groupName) {
    if (!draggingConnection.value) return

    const conn = connections.value.find((c) => c.name === draggingConnection.value)
    if (!conn) return

    if (conn.group === groupName) {
      dragOverGroup.value = null
      draggingConnection.value = null
      return
    }

    await api.moveToGroup(conn, groupName)
    dragOverGroup.value = null
    draggingConnection.value = null
  }

  function onDragOverHeader(e) {
    if (draggingConnection.value) {
      e.dataTransfer.dropEffect = 'move'
    }
  }

  async function onDropToHeader() {
    if (!draggingConnection.value) return

    const conn = connections.value.find((c) => c.name === draggingConnection.value)
    if (!conn || !conn.group) {
      draggingConnection.value = null
      return
    }

    await api.removeFromGroup(conn)
    draggingConnection.value = null
  }

  function toggleConnectionDatabases(connName) {
    const index = expandedConnections.value.indexOf(connName)
    if (index >= 0) {
      expandedConnections.value.splice(index, 1)
    } else {
      expandedConnections.value.push(connName)
      if (!connectionDatabases.value[connName]) {
        loadConnectionDatabases(connName)
      }
    }
  }

  async function loadConnectionDatabases(connName) {
    const conn = connections.value.find((c) => c.name === connName)
    if (!conn || !conn.active) return

    try {
      const result = await dbQueryDatabases(connName)
      if (result.success) {
        connectionDatabases.value[connName] = result.databases
      }
    } catch (error) {
      logError('加载数据库列表失败:', error)
    }
  }

  function toggleDatabaseObjects(connName, dbName) {
    const key = `${connName}_${dbName}`
    const index = expandedDatabases.value.indexOf(key)
    if (index >= 0) {
      expandedDatabases.value.splice(index, 1)
    } else {
      expandedDatabases.value.push(key)
      loadDatabaseObjects(connName, dbName)
    }
  }

  function toggleObjectCategory(connName, dbName, categoryType) {
    const key = `${connName}_${dbName}_${categoryType}`
    const index = expandedObjectCategories.value.indexOf(key)
    if (index >= 0) {
      expandedObjectCategories.value.splice(index, 1)
    } else {
      expandedObjectCategories.value.push(key)
      loadDatabaseCategory(connName, dbName, categoryType)
    }
  }

  function selectCategory(connection, database, categoryType) {
    api.selectConnection(connection)
    api.selectDatabase(database)
    selectedCategory.value = {
      connectionName: connection.name,
      database: database,
      type: categoryType
    }
    selectedInfoType.value = 'category'
    selectedObject.value = null
    const key = `${connection.name}_${database}`
    if (!expandedObjectCategories.value.includes(`${key}_${categoryType}`)) {
      expandedObjectCategories.value.push(`${key}_${categoryType}`)
    }
    loadDatabaseCategory(connection.name, database, categoryType)
  }

  function handleHeaderStatClick(categoryType) {
    const connection = selectedConnection.value
    const database = selectedDatabase.value
    if (!connection) {
      api.showMessage(t('请先在左侧选择连接'), 'warning')
      return
    }

    if (!connection.active) {
      api.showMessage(t('请先连接数据库'), 'warning')
      return
    }

    if (!database) {
      api.showMessage(t('请先在左侧选择数据库'), 'warning')
      return
    }

    if (!expandedConnections.value.includes(connection.name)) {
      expandedConnections.value.push(connection.name)
      if (!connectionDatabases.value[connection.name]) {
        loadConnectionDatabases(connection.name)
      }
    }

    const key = `${connection.name}_${database}`
    if (!expandedDatabases.value.includes(key)) {
      expandedDatabases.value.push(key)
    }

    selectCategory(connection, database, categoryType)
  }

  async function openDatabaseFromSidebar(conn, dbName) {
    api.selectConnection(conn)
    api.selectDatabase(dbName)
    api.selectDatabaseObject(dbName)
    const key = `${conn.name}_${dbName}`
    if (!openedDatabases.value.includes(key)) {
      openedDatabases.value.push(key)
    }
    if (!expandedDatabases.value.includes(key)) {
      expandedDatabases.value.push(key)
    }
    await loadDatabaseObjects(conn.name, dbName)
  }

  function isObjectCategoryLoaded(connName, dbName, categoryType) {
    const objects = databaseObjectsMap.value[`${connName}_${dbName}`]
    return Array.isArray(objects?.[categoryType])
  }

  function isObjectCategoryLoading(connName, dbName, categoryType) {
    return Boolean(objectCategoryLoading.value[`${connName}_${dbName}_${categoryType}`])
  }

  function mergeDatabaseObjects(key, patch) {
    databaseObjectsMap.value[key] = { ...(databaseObjectsMap.value[key] || {}), ...patch }
  }

  async function loadDatabaseCategory(connName, dbName, categoryType, options: any = {}) {
    if (!categoryType) return
    if (!options.force && isObjectCategoryLoaded(connName, dbName, categoryType)) return
    if (isObjectCategoryLoading(connName, dbName, categoryType)) return

    const key = `${connName}_${dbName}`
    objectCategoryLoading.value = { ...objectCategoryLoading.value, [`${key}_${categoryType}`]: true }
    try {
      if (categoryType === 'tables' || categoryType === 'views') {
        const result = await dbQueryTables(connName, dbName)
        const details = result.success ? result.details || [] : []
        mergeDatabaseObjects(key, {
          tables: details.filter((item) => !item.isView).map((item) => item.name),
          views: details.filter((item) => item.isView).map((item) => item.name)
        })
        return
      }

      const objectType = CATEGORY_OBJECT_TYPES[categoryType]
      if (!objectType) return
      const result = await dbQueryObjects(connName, dbName)
      const items = result?.success && Array.isArray(result.items) ? result.items : []
      mergeDatabaseObjects(key, {
        [categoryType]: items.filter((item) => item.type === objectType).map((item) => item.name)
      })
    } catch (error) {
      logError('加载数据库对象失败:', error)
      mergeDatabaseObjects(key, { [categoryType]: [] })
    } finally {
      const next = { ...objectCategoryLoading.value }
      delete next[`${key}_${categoryType}`]
      objectCategoryLoading.value = next
    }
  }

  async function loadDatabaseObjects(connName, dbName, categories = ['tables', 'views'], options: any = {}) {
    if (!Array.isArray(categories)) {
      options = categories
      categories = ['tables', 'views']
    }
    const list = [...categories]
    if (list.includes('tables') || list.includes('views')) {
      await loadDatabaseCategory(connName, dbName, 'tables', options)
    }
    for (const categoryType of list) {
      if (categoryType === 'tables' || categoryType === 'views') continue
      await loadDatabaseCategory(connName, dbName, categoryType, options)
    }
  }

  function resolveWorkspaceTarget(key) {
    const conn = [...connections.value]
      .filter((item) => item.active && key.startsWith(`${item.name}_`))
      .sort((a, b) => b.name.length - a.name.length)[0]
    if (!conn) return null
    return { connectionName: conn.name, database: key.slice(conn.name.length + 1) }
  }

  function resolveWorkspaceCategory(key) {
    const categoryType = WORKSPACE_CATEGORY_TYPES.find((type) => key.endsWith(`_${type}`))
    if (!categoryType) return null
    const databaseKey = key.slice(0, key.length - categoryType.length - 1)
    const target = resolveWorkspaceTarget(databaseKey)
    return target ? { ...target, databaseKey, categoryType } : null
  }

  function saveSidebarWorkspace() {
    try {
      localStorage.setItem(
        WORKSPACE_STORAGE_KEY,
        JSON.stringify({
          expandedConnections: [...expandedConnections.value],
          openedDatabases: [...openedDatabases.value],
          expandedDatabases: [...expandedDatabases.value],
          expandedObjectCategories: [...expandedObjectCategories.value],
          expandedGroups: [...expandedGroups.value],
          selectedConnection: selectedConnection.value?.name || '',
          selectedDatabase: selectedDatabase.value || '',
          selectedObject: selectedObject.value
            ? { type: selectedObject.value.type, name: selectedObject.value.name }
            : null
        })
      )
    } catch (error) {
      logError('保存数据库工作区失败:', error)
    }
  }

  function restoreSelectedObject(object, database) {
    const type = object?.type
    const name = typeof object?.name === 'string' ? object.name : ''
    if (type === 'table' && name) return api.selectTableObject(name)
    if (type === 'view' && name) return api.selectViewObject(name)
    if (type === 'function' && name) return api.selectFunctionObject(name)
    if (type === 'procedure' && name) return api.selectProcedureObject(name)
    if (type === 'trigger' && name) return api.selectTriggerObject(name)
    if (type === 'event' && name) return api.selectEventObject(name)
    return api.selectDatabaseObject(database)
  }

  async function restoreSidebarWorkspace() {
    let saved
    try {
      saved = JSON.parse(localStorage.getItem(WORKSPACE_STORAGE_KEY) || 'null')
    } catch {
      return false
    }
    if (!saved) return false

    const strings = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [])
    const activeNames = new Set(connections.value.filter((conn) => conn.active).map((conn) => conn.name))
    const targets = new Map()
    for (const key of [...strings(saved.openedDatabases), ...strings(saved.expandedDatabases)]) {
      const target = resolveWorkspaceTarget(key)
      if (target) targets.set(key, target)
    }

    const groupNames = new Set(groups.value)
    expandedGroups.value = strings(saved.expandedGroups).filter((name) => groupNames.has(name))
    expandedConnections.value = strings(saved.expandedConnections).filter((name) => activeNames.has(name))
    openedDatabases.value = strings(saved.openedDatabases).filter((key) => targets.has(key))
    expandedDatabases.value = strings(saved.expandedDatabases).filter((key) => targets.has(key))
    expandedObjectCategories.value = strings(saved.expandedObjectCategories).filter((key) => {
      const category = resolveWorkspaceCategory(key)
      return Boolean(category && targets.has(category.databaseKey))
    })

    await Promise.all(expandedConnections.value.map((name) => loadConnectionDatabases(name)))

    const databaseExists = (connectionName, database) => {
      const list = connectionDatabases.value[connectionName]
      return !Array.isArray(list) || list.includes(database)
    }
    const targetDatabaseExists = (key) => {
      const target = targets.get(key)
      return Boolean(target && databaseExists(target.connectionName, target.database))
    }
    openedDatabases.value = openedDatabases.value.filter(targetDatabaseExists)
    expandedDatabases.value = expandedDatabases.value.filter(targetDatabaseExists)
    expandedObjectCategories.value = expandedObjectCategories.value.filter((key) => {
      const category = resolveWorkspaceCategory(key)
      return Boolean(category && expandedDatabases.value.includes(category.databaseKey))
    })

    const expandedDatabaseKeys = new Set(expandedDatabases.value)
    const tasks = expandedDatabases.value.map((key) => {
      const target = targets.get(key)
      return target ? loadDatabaseObjects(target.connectionName, target.database) : Promise.resolve()
    })
    for (const key of expandedObjectCategories.value) {
      const category = resolveWorkspaceCategory(key)
      if (!category) continue
      if (
        expandedDatabaseKeys.has(category.databaseKey) &&
        (category.categoryType === 'tables' || category.categoryType === 'views')
      ) {
        continue
      }
      tasks.push(loadDatabaseCategory(category.connectionName, category.database, category.categoryType))
    }
    await Promise.all(tasks)

    const connectionName = typeof saved.selectedConnection === 'string' ? saved.selectedConnection : ''
    const conn = connections.value.find((item) => item.name === connectionName && item.active)
    if (conn) {
      api.selectConnection(conn)
      if (!connectionDatabases.value[conn.name]) await loadConnectionDatabases(conn.name)
      const database = typeof saved.selectedDatabase === 'string' ? saved.selectedDatabase : ''
      if (database && databaseExists(conn.name, database)) {
        await api.selectDatabase(database)
        restoreSelectedObject(saved.selectedObject, database)
      }
    }
    return true
  }

  let workspaceSaveTimer = null
  function scheduleSaveSidebarWorkspace() {
    clearTimeout(workspaceSaveTimer)
    workspaceSaveTimer = setTimeout(() => {
      workspaceSaveTimer = null
      saveSidebarWorkspace()
    }, 400)
  }

  watch(
    () =>
      [
        expandedGroups.value.join('\n'),
        expandedConnections.value.join('\n'),
        openedDatabases.value.join('\n'),
        expandedDatabases.value.join('\n'),
        expandedObjectCategories.value.join('\n'),
        selectedConnection.value?.name || '',
        selectedDatabase.value || '',
        selectedObject.value ? `${selectedObject.value.type}:${selectedObject.value.name}` : ''
      ].join('|'),
    scheduleSaveSidebarWorkspace
  )

  onBeforeUnmount(() => {
    if (workspaceSaveTimer === null) return
    clearTimeout(workspaceSaveTimer)
    workspaceSaveTimer = null
    saveSidebarWorkspace()
  })

  function handleSelectConnectionDatabase(conn, db) {
    api.selectConnection(conn)
    api.selectDatabase(db)
    api.selectDatabaseObject(db)
  }

  function handleSelectConnectionDatabaseTable(conn, db, table) {
    api.selectConnection(conn)
    api.selectDatabase(db)
    api.selectTableObject(table)
  }

  function handleSelectConnectionDatabaseView(conn, db, view) {
    api.selectConnection(conn)
    api.selectDatabase(db)
    api.selectViewObject(view)
  }

  function handleSelectConnectionDatabaseFunction(conn, db, func) {
    api.selectConnection(conn)
    api.selectDatabase(db)
    api.selectFunctionObject(func)
  }

  function handleSelectConnectionDatabaseProcedure(conn, db, proc) {
    api.selectConnection(conn)
    api.selectDatabase(db)
    api.selectProcedureObject(proc)
  }

  function handleSelectConnectionDatabaseTrigger(conn, db, trigger) {
    api.selectConnection(conn)
    api.selectDatabase(db)
    api.selectTriggerObject(trigger)
  }

  function handleSelectConnectionDatabaseEvent(conn, db, event) {
    api.selectConnection(conn)
    api.selectDatabase(db)
    api.selectEventObject(event)
  }

  function handleOpenNewGroupAndHide() {
    api.openNewGroupDialog()
    api.hideContextMenu()
  }

  function handleRemoveFromGroupAndHide() {
    if (contextMenu.value.target.group) {
      api.removeFromGroup(contextMenu.value.target)
    }
    api.hideContextMenu()
  }

  function handleMoveToGroupAndHide(g) {
    if (g !== contextMenu.value.target.group) {
      api.moveToGroup(contextMenu.value.target, g)
    }
    api.hideContextMenu()
  }

  function handleDumpDatabaseStructureAndHide() {
    api.dumpDatabase(contextMenu.value.target, 'structure')
    api.hideContextMenu()
  }

  function handleDumpDatabaseDataAndHide() {
    api.dumpDatabase(contextMenu.value.target, 'data')
    api.hideContextMenu()
  }

  function handleCopyTableStructureDataAndHide() {
    api.copyTable(contextMenu.value.target, 'structure_data')
    api.hideContextMenu()
  }

  function handleCopyTableStructureAndHide() {
    api.copyTable(contextMenu.value.target, 'structure')
    api.hideContextMenu()
  }

  function handleDumpTableStructureDataAndHide() {
    api.dumpTable(contextMenu.value.target, 'structure_data')
    api.hideContextMenu()
  }

  function handleDumpTableStructureAndHide() {
    api.dumpTable(contextMenu.value.target, 'structure')
    api.hideContextMenu()
  }

  function handleNewConnectionAndHide() {
    api.openCreateDialog()
    api.hideContextMenu()
  }

  function handleOpenManageAndHide() {
    api.openManageDialog()
    api.hideContextMenu()
  }

  function handleCloseAllConnectionsAndHide() {
    api.closeAllConnections()
    api.hideContextMenu()
  }

  function handleLoadConnectionsAndHide() {
    api.loadConnections()
    api.hideContextMenu()
  }

  function handleConnectAndHide() {
    api.selectConnection(contextMenu.value.target)
    api.connectToDatabase()
    api.hideContextMenu()
  }

  function handleDisconnectAndHide() {
    api.selectConnection(contextMenu.value.target)
    api.disconnectFromDatabase()
    api.hideContextMenu()
  }

  function handleNewConnectionInGroupAndHide() {
    api.openCreateDialog(contextMenu.value.target.group || '')
    api.hideContextMenu()
  }

  function handleOpenNewQueryAndHide() {
    api.openNewQuery(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleEditConnectionAndHide() {
    api.editConnection(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleDuplicateConnectionAndHide() {
    api.duplicateConnection(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleDeleteConnectionAndHide() {
    api.selectConnection(contextMenu.value.target)
    api.deleteConnection()
    api.hideContextMenu()
  }

  function handleNewConnectionInNamedGroupAndHide() {
    api.openCreateDialog(contextMenu.value.target.name)
    api.hideContextMenu()
  }

  function handleEditGroupAndHide() {
    api.editGroup(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleDeleteGroupAndHide() {
    api.deleteGroup(contextMenu.value.target.name)
    api.hideContextMenu()
  }

  function handleOpenDatabaseAndHide() {
    api.openDatabase(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleCloseDatabaseAndHide() {
    api.closeDatabase(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleEditDatabaseAndHide() {
    api.editDatabase(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleDeleteDatabaseAndHide() {
    api.deleteDatabase(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleNewQueryForDatabaseAndHide() {
    api.newQueryForDatabase(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleOpenCreateTableAndHide() {
    api.openCreateTableDialog(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleOpenSchemaDiffAndHide() {
    api.openSchemaDiffDialog(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleRunSqlFileAndHide() {
    api.runSqlFile(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleRefreshDatabaseAndHide() {
    api.refreshDatabase(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleRefreshCategoryAndHide() {
    api.refreshCategory(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleOpenTableAndHide() {
    api.openTable(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleOpenTableDesignerAndHide() {
    api.openTableDesignerTarget(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleDeleteTableAndHide() {
    api.deleteTable(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleEmptyTableAndHide() {
    api.emptyTable(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleTruncateTableAndHide() {
    api.truncateTable(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleRenameTableAndHide() {
    api.renameTable(contextMenu.value.target)
    api.hideContextMenu()
  }

  function handleRefreshTableAndHide() {
    api.refreshTable(contextMenu.value.target)
    api.hideContextMenu()
  }

  return {
    onDragStartConnection,
    onDragEndConnection,
    onDragOverGroup,
    onDragLeaveGroup,
    onDropToGroup,
    onDragOverHeader,
    onDropToHeader,
    toggleConnectionDatabases,
    loadConnectionDatabases,
    saveSidebarWorkspace,
    restoreSidebarWorkspace,
    toggleDatabaseObjects,
    toggleObjectCategory,
    selectCategory,
    handleHeaderStatClick,
    openDatabaseFromSidebar,
    loadDatabaseObjects,
    loadDatabaseCategory,
    handleSelectConnectionDatabase,
    handleSelectConnectionDatabaseTable,
    handleSelectConnectionDatabaseView,
    handleSelectConnectionDatabaseFunction,
    handleSelectConnectionDatabaseProcedure,
    handleSelectConnectionDatabaseTrigger,
    handleSelectConnectionDatabaseEvent,
    handleOpenNewGroupAndHide,
    handleRemoveFromGroupAndHide,
    handleMoveToGroupAndHide,
    handleDumpDatabaseStructureAndHide,
    handleDumpDatabaseDataAndHide,
    handleCopyTableStructureDataAndHide,
    handleCopyTableStructureAndHide,
    handleDumpTableStructureDataAndHide,
    handleDumpTableStructureAndHide,
    handleNewConnectionAndHide,
    handleOpenManageAndHide,
    handleCloseAllConnectionsAndHide,
    handleLoadConnectionsAndHide,
    handleConnectAndHide,
    handleDisconnectAndHide,
    handleNewConnectionInGroupAndHide,
    handleOpenNewQueryAndHide,
    handleEditConnectionAndHide,
    handleDuplicateConnectionAndHide,
    handleDeleteConnectionAndHide,
    handleNewConnectionInNamedGroupAndHide,
    handleEditGroupAndHide,
    handleDeleteGroupAndHide,
    handleOpenDatabaseAndHide,
    handleCloseDatabaseAndHide,
    handleEditDatabaseAndHide,
    handleDeleteDatabaseAndHide,
    handleNewQueryForDatabaseAndHide,
    handleOpenCreateTableAndHide,
    handleOpenSchemaDiffAndHide,
    handleRunSqlFileAndHide,
    handleRefreshDatabaseAndHide,
    handleRefreshCategoryAndHide,
    handleOpenTableAndHide,
    handleOpenTableDesignerAndHide,
    handleDeleteTableAndHide,
    handleEmptyTableAndHide,
    handleTruncateTableAndHide,
    handleRenameTableAndHide,
    handleRefreshTableAndHide
  }
}
