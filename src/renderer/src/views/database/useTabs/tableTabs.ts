// 表/视图标签页创建：同连接同库同表复用已有标签页

export function createTableTabs(deps) {
  const { activeTabId, defaultPageSize, tabs } = deps

  function createTableTab(connName, dbName, tableName, isView = false) {
    const existingTab = tabs.value.find(
      (t) => t.type === 'table' && t.connectionName === connName && t.database === dbName && t.tableName === tableName
    )
    if (existingTab) {
      activeTabId.value = existingTab.id
      return existingTab
    }

    const tableId = `table_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

    tabs.value.push({
      id: tableId,
      name: tableName,
      type: 'table',
      closable: true,
      connectionName: connName,
      database: dbName,
      tableName,
      queryResult: null,
      executing: false,
      fieldOrder: [],
      columns: [],
      primaryKeys: [],
      isView,
      filters: [],
      searchKeyword: '',
      pageSize: defaultPageSize.value,
      sortField: null,
      sortDirection: null,
      sorts: [],
      hiddenFields: [],
      fieldWidths: {},
      frozenCount: 0,
      rowEdits: {},
      rowDeletes: {},
      rowInserts: [],
      selectedRows: {},
      inTransaction: false
    })

    activeTabId.value = tableId

    return tabs.value.find((t) => t.id === tableId)
  }

  return { createTableTab }
}
