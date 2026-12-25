import { onBeforeUnmount, watch } from 'vue'
import { t } from '@/i18n'
import { logWarn } from '@/utils/log'
import { cloneFilterTree } from '../filterTree'

const TAB_STORAGE_KEY = 'ntoolbox-db-tabs'

// 标签页本地持久化：序列化、防抖保存、启动恢复与恢复后的自动加载

export function createTabPersistence(deps) {
  const { activeTabId, api, connections, defaultPageSize, tabs } = deps

  function serializeTab(tab) {
    if (tab.type === 'query') {
      return {
        id: tab.id,
        type: 'query',
        connectionName: tab.connectionName,
        database: tab.database,
        sqlQuery: tab.sqlQuery,
        name: tab.name,
        previewKey: tab.previewKey || null,
        resultView: tab.resultView || 'table',
        editorRatio: tab.editorRatio ?? 50
      }
    }
    return {
      id: tab.id,
      type: 'table',
      connectionName: tab.connectionName,
      database: tab.database,
      tableName: tab.tableName,
      pageSize: tab.pageSize,
      isView: Boolean(tab.isView),
      filters: cloneFilterTree(tab.filters),
      searchKeyword: tab.searchKeyword || '',
      sorts: (tab.sorts || []).map((sort) => ({ ...sort })),
      hiddenFields: [...(tab.hiddenFields || [])],
      fieldWidths: { ...(tab.fieldWidths || {}) },
      frozenCount: tab.frozenCount || 0
    }
  }

  function saveTabs() {
    try {
      localStorage.setItem(
        TAB_STORAGE_KEY,
        JSON.stringify({
          activeTabId: activeTabId.value,
          tabs: tabs.value.filter((tab) => tab.closable).map(serializeTab)
        })
      )
    } catch (error) {
      logWarn('保存数据库标签页失败:', error)
    }
  }

  async function restoreTabs() {
    let saved
    try {
      saved = JSON.parse(localStorage.getItem(TAB_STORAGE_KEY) || 'null')
    } catch {
      return false
    }
    const list = Array.isArray(saved) ? saved : Array.isArray(saved?.tabs) ? saved.tabs : []
    if (!list.length) return false

    let lastId = null
    let restoredActiveId = null
    for (const item of list.slice(0, 30)) {
      if (!item?.connectionName) continue
      if (!connections.value.some((conn) => conn.name === item.connectionName)) continue
      if (item.type === 'query') {
        const queryId = `query_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
        tabs.value.push({
          id: queryId,
          name: item.name || t('无标题-查询'),
          type: 'query',
          closable: true,
          connectionName: item.connectionName,
          database: item.database || '',
          sqlQuery: item.sqlQuery || '',
          previewKey: item.previewKey || null,
          resultView: item.resultView === 'chart' ? 'chart' : 'table',
          editorRatio: Number.isFinite(item.editorRatio) ? item.editorRatio : 50,
          queryResult: null,
          queryResults: [],
          activeResultIndex: 0,
          executing: false,
          canceling: false,
          requestId: null,
          inTransaction: false,
          editorRef: null
        })
        lastId = queryId
        if (item.id && item.id === saved?.activeTabId) restoredActiveId = queryId
      } else if (item.type === 'table' && item.tableName) {
        const isView = Boolean(item.isView)
        const exists = tabs.value.some(
          (tab) =>
            tab.type === 'table' &&
            tab.connectionName === item.connectionName &&
            tab.database === item.database &&
            tab.tableName === item.tableName
        )
        if (exists) continue
        const tableId = `table_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
        tabs.value.push({
          id: tableId,
          name: item.tableName,
          type: 'table',
          closable: true,
          connectionName: item.connectionName,
          database: item.database,
          tableName: item.tableName,
          queryResult: null,
          executing: false,
          fieldOrder: [],
          columns: [],
          primaryKeys: [],
          isView,
          filters: Array.isArray(item.filters) ? cloneFilterTree(item.filters) : [],
          searchKeyword: typeof item.searchKeyword === 'string' ? item.searchKeyword : '',
          pageSize: item.pageSize || defaultPageSize.value,
          sortField: null,
          sortDirection: null,
          sorts: Array.isArray(item.sorts) ? item.sorts.map((sort) => ({ ...sort })) : [],
          hiddenFields: Array.isArray(item.hiddenFields) ? [...item.hiddenFields] : [],
          fieldWidths: item.fieldWidths && typeof item.fieldWidths === 'object' ? { ...item.fieldWidths } : {},
          frozenCount: Number.isFinite(item.frozenCount) ? item.frozenCount : 0,
          rowEdits: {},
          rowDeletes: {},
          rowInserts: [],
          selectedRows: {},
          inTransaction: false,
          restored: true
        })
        lastId = tableId
        if (item.id && item.id === saved?.activeTabId) restoredActiveId = tableId
      }
    }

    if (saved?.activeTabId === 'object') activeTabId.value = 'object'
    else if (restoredActiveId) activeTabId.value = restoredActiveId
    else if (lastId) activeTabId.value = lastId
    return Boolean(lastId)
  }

  let saveTimer = null
  function scheduleSaveTabs() {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = null
      saveTabs()
    }, 400)
  }

  watch(
    () =>
      `${activeTabId.value || ''}\n${tabs.value
        .filter((tab) => tab.closable)
        .map((tab) => JSON.stringify(serializeTab(tab)))
        .join('\n')}`,
    () => scheduleSaveTabs()
  )

  onBeforeUnmount(() => {
    if (saveTimer === null) return
    clearTimeout(saveTimer)
    saveTimer = null
    saveTabs()
  })

  function loadRestoredActiveTab() {
    const tab = tabs.value.find((item) => item.id === activeTabId.value)
    if (!tab || tab.type !== 'table' || !tab.restored || tab.queryResult || tab.executing) return
    const conn = connections.value.find((item) => item.name === tab.connectionName)
    if (!conn?.active) return
    api.executeTableQuery?.(tab, 1)
  }

  watch(activeTabId, loadRestoredActiveTab)

  watch(
    () => {
      const tab = tabs.value.find((item) => item.id === activeTabId.value)
      return Boolean(connections.value.find((item) => item.name === tab?.connectionName)?.active)
    },
    (active, wasActive) => {
      if (active && !wasActive) loadRestoredActiveTab()
    }
  )

  return { saveTabs, restoreTabs }
}
