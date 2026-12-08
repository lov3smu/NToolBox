import { dbGetTableData } from '@/ipc'
import { logError } from '@/utils/log'

export function createTableData({
  api,
  ensureTableState,
  confirmDiscardPending,
  selectedDatabase,
  lastExecutedSql,
  lastExecutedTime,
  options
}) {
  async function openTable(target) {
    if (!target.connection || !target.database || !target.table) return

    api.selectConnection(target.connection)
    selectedDatabase.value = target.database

    if (!target.connection.active) {
      await api.connectToDatabase()
    }

    const tab = api.createTableTab(target.connection.name, target.database, target.table, Boolean(target.isView))
    if (tab) {
      await executeTableQuery(tab, 1)
    }
  }

  async function executeTableQuery(tab, page) {
    ensureTableState(tab)
    if (!tab.connectionName || !tab.database || !tab.tableName) return

    const requestedPage = Math.max(1, Number(page) || 1)
    tab.executing = true
    const startedAt = Date.now()

    try {
      const filters = tab.filters
        .filter((filter) => filter.field && filter.operator)
        .map((filter) => {
          if (filter.operator === 'BETWEEN' && typeof filter.value === 'string') {
            const [start, end] = filter.value.split(/[,~]/).map((value) => value.trim())
            return { ...filter, value: [start ?? null, end ?? null] }
          }
          return { ...filter }
        })
      const countSignature = JSON.stringify({ filters, search: tab.searchKeyword })
      const previousResult = tab.queryResult?.success ? tab.queryResult : null
      const reuseTotal =
        requestedPage > 1 &&
        previousResult?.countSignature === countSignature &&
        Number.isFinite(previousResult.totalRows)

      const result = await dbGetTableData(tab.connectionName, tab.database, tab.tableName, {
        page: requestedPage,
        pageSize: tab.pageSize,
        filters,
        search: tab.searchKeyword,
        sort: tab.sorts.length ? tab.sorts.map((item) => ({ field: item.field, order: item.order })) : null,
        total: reuseTotal ? previousResult.totalRows : undefined,
        exactCount: options.exactCount?.value === true
      })

      if (!result.success) {
        tab.queryResult = { success: false, error: result.error }
        return
      }

      lastExecutedSql.value = result.sql || ''
      lastExecutedTime.value = Date.now() - startedAt

      const fieldNames = (result.fields || []).map((field) => field.name)
      const keepOrder =
        tab.fieldOrder.length > 0 &&
        fieldNames.every((name) => tab.fieldOrder.includes(name)) &&
        tab.fieldOrder.every((name) => fieldNames.includes(name))
      tab.fieldOrder = keepOrder ? tab.fieldOrder : fieldNames

      tab.columns = result.columns || []
      tab.primaryKeys = result.primaryKeys || []
      tab.isView = Boolean(result.isView)

      tab.queryResult = {
        success: true,
        rows: result.rows || [],
        fields: result.fields || [],
        lazyColumns: result.lazyColumns || [],
        countApproximate: Boolean(result.countApproximate),
        countSignature,
        totalRows: result.total,
        currentPage: result.page,
        totalPages: result.pageCount,
        pageSize: result.pageSize,
        isSelect: true,
        isView: tab.isView,
        duration: Date.now() - startedAt,
        jumpPage: result.page
      }

      tab.selectedRows = {}
      tab.rowEdits = {}
      tab.rowDeletes = {}
      tab.rowInserts = []
    } catch (error) {
      logError('查询表数据失败:', error)
      tab.queryResult = { success: false, error: error.message }
    } finally {
      tab.executing = false
    }
  }

  async function setTablePageSize(tab, size) {
    ensureTableState(tab)
    if (!(await confirmDiscardPending(tab))) return
    const value = Math.min(500, Math.max(1, Number(size) || 100))
    tab.pageSize = value
    await executeTableQuery(tab, 1)
  }

  return {
    openTable,
    executeTableQuery,
    setTablePageSize
  }
}
