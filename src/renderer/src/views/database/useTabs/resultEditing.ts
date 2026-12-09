import { markRaw } from 'vue'
import { t } from '@/i18n'
import { dbApplyTableChanges, dbExecuteQuery, dbGetTableMeta } from '@/ipc'
import { buildPendingSql, coerceValue, keysForRow, rowKeyFor, isSameValue, NULL_CELL } from '../rowEditing'
import { findUniqueKey, parseSimpleSelectSource } from './sqlSource'
import { getResultPendingCounts, hasResultPendingChanges, resetResultChanges } from './resultState'

// 结果集就地编辑：来源解析、行选中、单元格修改、新增/删除行与提交保存

export function createResultEditing(deps) {
  const { api, autoLimit, connections, limitCount, sqlPreviewDialog } = deps

  function engineForConnection(connName) {
    return connections.value?.find((conn) => conn.name === connName)?.engine || 'mysql'
  }

  async function resolveResultEditing(tab, result) {
    result.editSource = null
    result.readonlyReason = ''
    result.editChecked = false
    result.editLoading = false
    result.editMode = false
    resetResultChanges(result)

    if (!result?.isSelect || !result?.rows?.length) return

    const source = parseSimpleSelectSource(result.sql)
    if (!source) {
      result.readonlyReason = t('仅支持单表 SELECT（不支持 JOIN、聚合、UNION 或字段别名）')
      result.editChecked = true
      return
    }

    const database = source.database || tab.database
    if (!database) {
      result.readonlyReason = t('无法确定结果来源数据库')
      result.editChecked = true
      return
    }

    result.editLoading = true
    try {
      const meta = await dbGetTableMeta(tab.connectionName, database, source.tableName)
      if (!meta.success) {
        result.readonlyReason = meta.error || t('读取来源表结构失败')
        return
      }
      if (meta.isView) {
        result.readonlyReason = t('视图结果不支持直接编辑')
        return
      }
      const fieldNames = (result.fields || []).map((field) => field.name)
      const columnNames = new Set((meta.columns || []).map((column) => column.name))
      if (!fieldNames.length || new Set(fieldNames).size !== fieldNames.length) {
        result.readonlyReason = t('结果字段无法唯一定位到表字段')
        return
      }
      if (fieldNames.some((name) => !columnNames.has(name))) {
        result.readonlyReason = t('结果包含表达式或别名，无法定位到表字段')
        return
      }
      const primaryKeys = meta.primaryKeys?.length ? [...meta.primaryKeys] : findUniqueKey(meta)
      if (!primaryKeys.length) {
        result.readonlyReason = t('来源表没有主键或非空唯一键，无法安全定位行')
        return
      }
      if (!primaryKeys.every((name) => fieldNames.includes(name))) {
        result.readonlyReason = t('结果缺少定位字段：{p0}', { p0: primaryKeys.join(', ') })
        return
      }
      result.editSource = {
        database,
        tableName: source.tableName,
        primaryKeys,
        isUniqueKey: !meta.primaryKeys?.length,
        columns: meta.columns || [],
        engine: engineForConnection(tab.connectionName)
      }
    } catch (error) {
      result.readonlyReason = t('读取来源表结构失败: ') + error.message
    } finally {
      result.editLoading = false
      result.editChecked = true
    }
  }

  function canEditResult(result) {
    return Boolean(result?.editSource?.primaryKeys?.length)
  }

  function resultColumnMeta(result, fieldName) {
    return (result?.editSource?.columns || []).find((column) => column.name === fieldName)
  }

  function resultRowKey(result, row) {
    return rowKeyFor(result?.editSource?.primaryKeys, row)
  }

  function isResultRowDeleted(result, row) {
    const key = resultRowKey(result, row)
    return Boolean(key && result.rowDeletes?.[key])
  }

  function isResultRowUpdated(result, row) {
    const key = resultRowKey(result, row)
    return Boolean(key && result.rowEdits?.[key])
  }

  function isResultRowSelected(result, row) {
    const key = resultRowKey(result, row)
    return Boolean(key && result.selectedRows?.[key])
  }

  function getResultCellValue(result, row, fieldName) {
    const key = resultRowKey(result, row)
    const entry = key ? result.rowEdits?.[key] : null
    if (entry && Object.prototype.hasOwnProperty.call(entry.values, fieldName)) {
      return entry.values[fieldName]
    }
    return row[fieldName]
  }

  function isResultCellEdited(result, row, fieldName) {
    const key = resultRowKey(result, row)
    const entry = key ? result.rowEdits?.[key] : null
    return Boolean(entry && Object.prototype.hasOwnProperty.call(entry.values, fieldName))
  }

  function updateResultCell(result, row, fieldName, raw) {
    if (!canEditResult(result)) return
    const key = resultRowKey(result, row)
    if (!key) return
    const column = resultColumnMeta(result, fieldName)
    const value = coerceValue(column, raw)
    const entry = result.rowEdits[key] || {
      keys: keysForRow(result.editSource.primaryKeys, row),
      values: {}
    }
    if (isSameValue(value, row[fieldName])) {
      delete entry.values[fieldName]
    } else {
      entry.values[fieldName] = value
    }
    if (Object.keys(entry.values).length) {
      result.rowEdits[key] = entry
    } else {
      delete result.rowEdits[key]
    }
  }

  function setResultCellNull(result, row, fieldName) {
    updateResultCell(result, row, fieldName, NULL_CELL)
  }

  function clearResultCellEdit(result, row, fieldName) {
    const key = resultRowKey(result, row)
    if (!key) return
    const entry = result.rowEdits[key]
    if (!entry) return
    delete entry.values[fieldName]
    if (!Object.keys(entry.values).length) delete result.rowEdits[key]
  }

  function toggleResultRowSelection(result, row) {
    if (!canEditResult(result)) return
    const key = resultRowKey(result, row)
    if (!key) return
    if (result.selectedRows[key]) {
      delete result.selectedRows[key]
    } else {
      result.selectedRows[key] = keysForRow(result.editSource.primaryKeys, row)
    }
  }

  function toggleAllResultRows(result, checked) {
    if (!canEditResult(result)) return
    if (!checked) {
      result.selectedRows = {}
      return
    }
    const next: any = {}
    for (const row of result.rows || []) {
      if (isResultRowDeleted(result, row)) continue
      const key = resultRowKey(result, row)
      if (key) next[key] = keysForRow(result.editSource.primaryKeys, row)
    }
    result.selectedRows = next
  }

  function isAllResultRowsSelected(result) {
    const rows = (result?.rows || []).filter((row) => !isResultRowDeleted(result, row))
    if (!rows.length) return false
    return rows.every((row) => isResultRowSelected(result, row))
  }

  function deleteResultRow(result, row) {
    const key = resultRowKey(result, row)
    if (!key) return
    result.rowDeletes[key] = keysForRow(result.editSource.primaryKeys, row)
    delete result.selectedRows[key]
  }

  function deleteSelectedResultRows(result) {
    const selected = Object.entries(result.selectedRows || {})
    if (!selected.length) {
      api.showMessage(t('请先勾选要删除的行'), 'warning')
      return
    }
    for (const [key, keys] of selected) {
      result.rowDeletes[key] = keys
      delete result.selectedRows[key]
    }
  }

  function restoreResultDeletedRow(result, row) {
    const key = resultRowKey(result, row)
    if (key) delete result.rowDeletes[key]
  }

  function addResultRow(result) {
    if (!canEditResult(result)) return
    result.rowInserts.push({ values: {} })
  }

  function setResultNewRowValue(result, index, fieldName, raw) {
    const draft = result.rowInserts[index]
    if (!draft) return
    draft.values[fieldName] = coerceValue(resultColumnMeta(result, fieldName), raw)
  }

  function setResultNewRowNull(result, index, fieldName) {
    const draft = result.rowInserts[index]
    if (!draft) return
    draft.values[fieldName] = null
  }

  function removeResultNewRow(result, index) {
    result.rowInserts.splice(index, 1)
  }

  async function discardResultChanges(result) {
    if (!hasResultPendingChanges(result)) return
    if (!(await api.showConfirm(t('确定撤销结果中的所有未提交修改吗？')))) return
    resetResultChanges(result)
  }

  async function toggleResultEditMode(result) {
    if (!canEditResult(result)) {
      await api.showMessage(result?.readonlyReason || t('当前结果不支持编辑'), 'warning')
      return
    }
    if (result.editMode && hasResultPendingChanges(result)) {
      const confirmed = await api.showConfirm(t('退出编辑会丢弃未提交的修改，是否继续？'))
      if (!confirmed) return
      resetResultChanges(result)
    }
    result.editMode = !result.editMode
  }

  function previewResultChanges(result) {
    if (!canEditResult(result)) return
    const sql = buildPendingSql({
      database: result.editSource.database,
      tableName: result.editSource.tableName,
      rowEdits: result.rowEdits,
      rowDeletes: result.rowDeletes,
      rowInserts: result.rowInserts,
      engine: result.editSource.engine
    })
    if (!sql) {
      api.showMessage(t('没有待保存的修改'), 'info')
      return
    }
    sqlPreviewDialog.value = { show: true, title: t('待执行的 SQL'), sql }
  }

  async function refreshResultAfterSave(tab, result) {
    const sql = String(result.sql || '')
      .trim()
      .replace(/;\s*$/, '')
    const hasLimit = /\blimit\b/i.test(sql)
    const limitValue = autoLimit.value ? limitCount.value : 100000
    const executed = await dbExecuteQuery(tab.connectionName, sql, result.params || [], {
      autoLimit: !hasLimit,
      limit: limitValue,
      database: result.editSource.database
    })
    if (!executed.success) throw new Error(executed.error || t('刷新结果失败'))

    result.rows = markRaw(executed.rows || [])
    result.fields = executed.fields || []
    result.rowCount = executed.rowCount || result.rows.length
    result.pageCache = new Map()
    if (!hasLimit) {
      try {
        const countResult = await dbExecuteQuery(
          tab.connectionName,
          `SELECT COUNT(*) AS total FROM (${sql}) AS __ntb_count`,
          result.params || [],
          { autoLimit: false, database: result.editSource.database }
        )
        if (countResult.success && countResult.rows?.[0]) {
          result.totalRows = Number(countResult.rows[0].total) || result.rows.length
          result.totalPages = Math.max(1, Math.ceil(result.totalRows / limitValue))
          result.currentPage = 1
          result.jumpPage = 1
          result.pageSize = limitValue
        }
      } catch {
        // 计数失败时保留原有分页信息
      }
    }

    await resolveResultEditing(tab, result)
    if (result.editSource) result.editMode = true
  }

  async function saveResultChanges(tab, result) {
    if (!canEditResult(result) || !hasResultPendingChanges(result)) {
      await api.showMessage(t('没有待保存的修改'), 'info')
      return
    }
    result.saving = true
    try {
      const updates = Object.values(result.rowEdits as Record<string, any>)
        .filter((entry: any) => Object.keys(entry.values || {}).length > 0)
        .map((entry: any) => ({ keys: { ...entry.keys }, values: { ...entry.values } }))
      const deletes = Object.values(result.rowDeletes as Record<string, any>).map((keys: any) => ({ ...keys }))
      const inserts = result.rowInserts.map((draft) => {
        const values: any = {}
        for (const [field, raw] of Object.entries(draft.values || {})) {
          const column = resultColumnMeta(result, field)
          if (column?.autoIncrement && (raw === undefined || raw === null)) continue
          values[field] = coerceValue(column, raw)
        }
        return values
      })

      const saved = await dbApplyTableChanges(
        tab.connectionName,
        result.editSource.database,
        result.editSource.tableName,
        { updates, deletes, inserts }
      )
      if (!saved.success) {
        await api.showMessage(t('保存失败: ') + (saved.error || ''), 'error')
        return
      }

      await api.showMessage(
        t('保存成功（更新 {p0}，删除 {p1}，新增 {p2}）', {
          p0: saved.updated || 0,
          p1: saved.deleted || 0,
          p2: saved.inserted || 0
        }),
        'success'
      )
      await refreshResultAfterSave(tab, result)
      await api.loadDatabaseObjects(tab.connectionName, result.editSource.database, undefined, { force: true })
    } catch (error) {
      await api.showMessage(t('保存结果失败: ') + error.message, 'error')
    } finally {
      result.saving = false
    }
  }

  return {
    resolveResultEditing,
    canEditResult,
    resultColumnMeta,
    resultRowKey,
    getResultPendingCounts,
    hasResultPendingChanges,
    isResultRowDeleted,
    isResultRowUpdated,
    isResultRowSelected,
    getResultCellValue,
    isResultCellEdited,
    updateResultCell,
    setResultCellNull,
    clearResultCellEdit,
    toggleResultRowSelection,
    toggleAllResultRows,
    isAllResultRowsSelected,
    deleteResultRow,
    deleteSelectedResultRows,
    restoreResultDeletedRow,
    addResultRow,
    setResultNewRowValue,
    setResultNewRowNull,
    removeResultNewRow,
    discardResultChanges,
    toggleResultEditMode,
    previewResultChanges,
    saveResultChanges
  }
}
