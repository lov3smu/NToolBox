import { createQueryTabs } from './useTabs/queryTabs'
import { createResultEditing } from './useTabs/resultEditing'
import { createTableTabs } from './useTabs/tableTabs'
import { createTabContext } from './useTabs/tabContext'
import { createTabLifecycle } from './useTabs/tabLifecycle'
import { createTabPersistence } from './useTabs/tabPersistence'
import { collectTabWork, formatTabWork } from './useTabs/tabWork'

// 数据库标签页组合入口：模块拆分见 ./useTabs/（生命周期 / 查询 / 表 / 上下文 / 结果编辑 / 持久化）
export function createTabs(state, api, options: any = {}) {
  const {
    activeTabId,
    autoLimit,
    connectionDatabases,
    connections,
    databaseObjectsMap,
    defaultPageSize,
    explainDialog,
    lastExecutedSql,
    lastExecutedTime,
    limitCount,
    resultCompareDialog,
    sqlParamsDialog,
    sqlPreviewDialog,
    tableSchemas,
    tabs,
    transactionConnections
  } = state

  const resultEditing = createResultEditing({ api, autoLimit, connections, limitCount, sqlPreviewDialog })
  // resolveResultEditing 只供执行流程内部使用，不属于原有对外接口
  const { resolveResultEditing, ...resultEditingApi } = resultEditing
  const queryTabs = createQueryTabs({
    activeTabId,
    api,
    autoLimit,
    connections,
    explainDialog,
    lastExecutedSql,
    lastExecutedTime,
    limitCount,
    options,
    resultCompareDialog,
    resolveResultEditing,
    sqlParamsDialog,
    tabs,
    transactionConnections
  })
  const tableTabs = createTableTabs({ activeTabId, defaultPageSize, tabs })
  const tabContext = createTabContext({ api, connectionDatabases, databaseObjectsMap, tableSchemas })
  const tabLifecycle = createTabLifecycle({
    activeTabId,
    api,
    executeQueryForTab: queryTabs.executeQueryForTab,
    options,
    tabs,
    transactionConnections
  })
  const tabPersistence = createTabPersistence({ activeTabId, api, connections, defaultPageSize, tabs })

  return {
    collectTabWork,
    formatTabWork,
    ...tabLifecycle,
    ...tableTabs,
    ...tabContext,
    ...queryTabs,
    ...resultEditingApi,
    ...tabPersistence
  }
}
