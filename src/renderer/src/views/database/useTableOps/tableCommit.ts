import { t } from '@/i18n'
import { dbApplyTableChanges } from '@/api'
import { buildPendingSql, coerceValue } from '../rowEditing'
import { logError } from '@/utils/log'

export function createTableCommit({
  api,
  ensureTableState,
  hasPendingChanges,
  engineForConnection,
  executeTableQuery,
  sqlPreviewDialog
}) {
  function buildPendingSqlForTab(tab) {
    ensureTableState(tab)
    return buildPendingSql({
      database: tab.database,
      tableName: tab.tableName,
      rowEdits: tab.rowEdits,
      rowDeletes: tab.rowDeletes,
      rowInserts: tab.rowInserts,
      engine: engineForConnection(tab.connectionName)
    })
  }

  function previewChanges(tab) {
    const sql = buildPendingSqlForTab(tab)
    if (!sql) {
      api.showMessage(t('没有待保存的修改'), 'info')
      return
    }
    sqlPreviewDialog.value = {
      show: true,
      title: t('待执行的 SQL'),
      sql
    }
  }

  async function saveTableChanges(tab) {
    ensureTableState(tab)
    if (!hasPendingChanges(tab)) {
      api.showMessage(t('没有待保存的修改'), 'info')
      return
    }

    tab.executing = true
    try {
      // 传纯对象，响应式代理无法通过 Electron IPC 的结构化克隆
      const updates = Object.values(tab.rowEdits as Record<string, any>)
        .filter((entry: any) => Object.keys(entry.values || {}).length > 0)
        .map((entry: any) => ({ keys: { ...entry.keys }, values: { ...entry.values } }))
      const deletes = Object.values(tab.rowDeletes as Record<string, any>).map((keys: any) => ({ ...keys }))
      const inserts = tab.rowInserts.map((draft) => {
        const values: any = {}
        for (const [field, raw] of Object.entries(draft.values || {})) {
          const column = tab.columns.find((item) => item.name === field)
          if (column?.autoIncrement && (raw === '' || raw === null)) continue
          values[field] = coerceValue(column, raw)
        }
        return values
      })

      const result = await dbApplyTableChanges(tab.connectionName, tab.database, tab.tableName, {
        updates,
        deletes,
        inserts
      })

      if (!result.success) {
        await api.showMessage(t('保存失败: ') + result.error, 'error')
        return
      }

      await api.showMessage(
        t('保存成功（更新 {p0}，删除 {p1}，新增 {p2}）', {
          p0: result.updated || 0,
          p1: result.deleted || 0,
          p2: result.inserted || 0
        }),
        'success'
      )
      await executeTableQuery(tab, tab.queryResult?.currentPage || 1)
      await api.loadDatabaseObjects(tab.connectionName, tab.database, { force: true })
    } catch (error) {
      logError('保存表数据失败:', error)
      await api.showMessage(t('保存表数据失败: ') + error.message, 'error')
    } finally {
      tab.executing = false
    }
  }

  return {
    buildPendingSqlForTab,
    previewChanges,
    saveTableChanges
  }
}
