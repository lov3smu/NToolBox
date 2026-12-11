import { normalizeFilterTree } from '../filterTree'

export function createTableState({ connections, defaultPageSize }) {
  function engineForConnection(connName) {
    return connections.value?.find((conn) => conn.name === connName)?.engine || 'mysql'
  }

  const TABLE_VIEW_KEY = 'ntoolbox-db-table-views'

  function tableViewKey(tab) {
    return [tab.connectionName, tab.database, tab.tableName].join('|')
  }

  function readTableViewConfigs() {
    try {
      const parsed = JSON.parse(localStorage.getItem(TABLE_VIEW_KEY) || '{}')
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
      return {}
    }
  }

  function loadTableViewConfig(tab) {
    if (tab.viewConfigLoaded) return
    tab.viewConfigLoaded = true
    const config = readTableViewConfigs()[tableViewKey(tab)] || {}
    if (Array.isArray(config.hiddenFields)) tab.hiddenFields = config.hiddenFields
    if (config.fieldWidths && typeof config.fieldWidths === 'object') tab.fieldWidths = config.fieldWidths
    if (Number.isFinite(config.frozenCount)) tab.frozenCount = config.frozenCount
  }

  function saveTableViewConfig(tab) {
    try {
      const configs = readTableViewConfigs()
      configs[tableViewKey(tab)] = {
        hiddenFields: tab.hiddenFields || [],
        fieldWidths: tab.fieldWidths || {},
        frozenCount: tab.frozenCount || 0
      }
      localStorage.setItem(TABLE_VIEW_KEY, JSON.stringify(configs))
    } catch {
      // 本地存储不可用时忽略列视图记忆
    }
  }

  function syncSortState(tab) {
    const current = Array.isArray(tab.sorts) ? tab.sorts : []
    const valid = current.filter((item) => item && item.field)
    if (valid.length !== current.length) tab.sorts = valid
    const firstField = valid[0]?.field || null
    const firstOrder = valid[0]?.order || null
    if (tab.sortField !== firstField) tab.sortField = firstField
    if (tab.sortDirection !== firstOrder) tab.sortDirection = firstOrder
  }

  function ensureTableState(tab) {
    if (!Array.isArray(tab.filters)) tab.filters = []
    normalizeFilterTree(tab.filters)
    if (tab.searchKeyword === undefined) tab.searchKeyword = ''
    if (!tab.pageSize) tab.pageSize = defaultPageSize.value
    if (!Array.isArray(tab.sorts)) {
      tab.sorts = tab.sortField ? [{ field: tab.sortField, order: tab.sortDirection || 'ASC' }] : []
    }
    syncSortState(tab)
    if (!tab.rowEdits) tab.rowEdits = {}
    if (!tab.rowDeletes) tab.rowDeletes = {}
    if (!tab.rowInserts) tab.rowInserts = []
    if (!tab.selectedRows) tab.selectedRows = {}
    if (!tab.columns) tab.columns = []
    if (!tab.primaryKeys) tab.primaryKeys = []
    if (!tab.fieldOrder) tab.fieldOrder = []
    if (!Array.isArray(tab.hiddenFields)) tab.hiddenFields = []
    if (!tab.fieldWidths || typeof tab.fieldWidths !== 'object') tab.fieldWidths = {}
    if (!Number.isFinite(tab.frozenCount)) tab.frozenCount = 0
    if (tab.isView === undefined) tab.isView = false
    loadTableViewConfig(tab)
  }

  return {
    engineForConnection,
    ensureTableState,
    syncSortState,
    saveTableViewConfig
  }
}
