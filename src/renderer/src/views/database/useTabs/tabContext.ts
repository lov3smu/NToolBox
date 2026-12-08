import { t } from '@/i18n'
import { dbGetErData } from '@/api'

// 标签页的连接/库/表上下文：库列表、表列表、ER 结构缓存与联动清理

export function createTabContext(deps) {
  const { api, connectionDatabases, databaseObjectsMap, tableSchemas } = deps

  function getTabDatabases(tab) {
    if (!tab.connectionName) return []
    return connectionDatabases.value[tab.connectionName] || []
  }

  function getTabTables(tab) {
    if (!tab.connectionName || !tab.database) return []
    const key = `${tab.connectionName}_${tab.database}`
    return databaseObjectsMap.value[key]?.tables || []
  }

  async function loadTabSchema(tab, { force = false } = {}) {
    if (!tab?.connectionName || !tab?.database) return
    const key = `${tab.connectionName}_${tab.database}`
    if (!force && tableSchemas.value[key]) return

    try {
      const result = await dbGetErData(tab.connectionName, tab.database)
      if (!result?.success) return
      const schema: any = {}
      for (const table of result.tables || []) {
        const columns = (table.columns || []).map((column) => {
          const notes = [
            column.columnKey === 'PRI' ? t('主键') : column.columnKey === 'UNI' ? t('唯一') : '',
            column.nullable === 'NO' ? t('非空') : t('可空')
          ]
          return {
            label: column.name,
            type: 'property',
            detail: column.columnType || undefined,
            info: notes.filter(Boolean).join(' · ') || undefined
          }
        })
        schema[table.name] = {
          self: {
            label: table.name,
            type: 'class',
            detail: t('表'),
            info: table.comment || undefined
          },
          children: columns
        }
      }
      tableSchemas.value = { ...tableSchemas.value, [key]: schema }
    } catch {
      return
    }
  }

  function getTabSchema(tab) {
    if (!tab?.connectionName || !tab?.database) return null
    return tableSchemas.value[`${tab.connectionName}_${tab.database}`] || null
  }

  function getTabPlaceholder(tab) {
    if (!tab.connectionName) return t('请先选择数据库连接...')
    if (!tab.database) return t('请选择数据库...')
    return t('输入SQL查询...')
  }

  async function onTabConnectionChange(tab) {
    tab.database = ''
    tab.sqlQuery = ''
    tab.queryResult = null

    if (tab.connectionName) {
      await api.loadConnectionDatabases(tab.connectionName)
    }
  }

  async function onTabDatabaseChange(tab) {
    tab.sqlQuery = ''
    tab.queryResult = null

    if (tab.connectionName && tab.database) {
      const key = `${tab.connectionName}_${tab.database}`
      if (!databaseObjectsMap.value[key]) {
        await api.loadDatabaseObjects(tab.connectionName, tab.database)
      }
    }
  }

  return {
    getTabDatabases,
    getTabTables,
    loadTabSchema,
    getTabSchema,
    getTabPlaceholder,
    onTabConnectionChange,
    onTabDatabaseChange
  }
}
