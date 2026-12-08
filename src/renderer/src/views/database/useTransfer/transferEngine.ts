// 单个对象的传输执行：建表/清空后分页复制数据、视图与存储对象定义迁移、超时解析
import { t } from '@/i18n'
import { applyDataMasking } from '@shared/dataMasking'
import {
  dbExecuteQuery,
  dbGetObjectDefinition,
  dbGetTableData,
  dbGetTableMeta,
  dbGetTableStructure,
  dbInsertRows
} from '@/ipc'
import {
  applyNameCase,
  buildDropStatement,
  buildTruncateStatement,
  getTransferTypeLabel,
  remapRow,
  stripDefiner,
  transformTableDdl,
  transformViewDdl,
  transferObjectKey
} from '../transferPlan'

export function createTransferEngine({ connections }) {
  function resolveTransferTimeout(dialog, connectionName, kind) {
    if (dialog.timeoutMode !== 'inherit') {
      const seconds = Number(dialog.timeoutMode)
      return Number.isFinite(seconds) && seconds > 0 ? seconds : 0
    }

    const conn = connections.value.find((item) => item.name === connectionName)
    if (!conn) return 0
    if (kind === 'read' && conn.enableReadTimeout === false) return 0
    if (kind === 'write' && conn.enableWriteTimeout === false) return 0
    const seconds = Number(kind === 'read' ? conn.readTimeout : conn.writeTimeout)
    return Number.isFinite(seconds) && seconds > 0 ? seconds : 0
  }

  function collectTargetObjects(result) {
    const map = new Map()
    for (const item of result.items || []) {
      if (!item?.type || !item?.name) continue
      if (!['table', 'view', 'procedure', 'function', 'trigger', 'event'].includes(item.type)) continue
      map.set(transferObjectKey(item), item)
    }
    return map
  }

  async function copyTableData(context, sourceName, targetName, meta) {
    const { dialog, batchSize, sourceTimeout, targetTimeout } = context
    const structure = await dbGetTableStructure(dialog.targetConnection, dialog.targetDatabase, targetName)
    if (!structure.success) {
      return { status: 'failed', error: structure.error || t('读取目标表结构失败') }
    }

    const targetFields = structure.fields || []
    const sort = (meta?.primaryKeys || []).map((field) => ({ field, order: 'ASC' }))
    let page = 1
    let copied = 0

    while (true) {
      const data = await dbGetTableData(dialog.sourceConnection, dialog.sourceDatabase, sourceName, {
        page,
        pageSize: batchSize,
        sort,
        timeout: sourceTimeout
      })
      if (!data.success) {
        return { status: 'failed', error: data.error || t('读取源表数据失败'), rows: copied }
      }

      const mapped = (data.rows || []).map((row) => remapRow(row, targetFields)).filter(Boolean)
      const rows = applyDataMasking(mapped, context.maskPresets).rows
      if (rows.length) {
        const inserted = await dbInsertRows(dialog.targetConnection, dialog.targetDatabase, targetName, rows, {
          timeout: targetTimeout
        })
        if (!inserted.success) {
          return { status: 'failed', error: inserted.error || t('写入目标表失败'), rows: copied }
        }
        copied += inserted.inserted ?? rows.length
        dialog.progress = t('{p0}（已写入 {p1} 行）', { p0: context.currentLabel, p1: copied })
      }

      if (page >= data.pageCount) break
      page++
    }

    return { status: 'transferred', rows: copied }
  }

  async function transferTable(context, object) {
    const { dialog, contentMode, targetMode, tableNameCase, columnNameCase, targetTimeout } = context
    const targetName = applyNameCase(object.name, tableNameCase)
    const key = `table:${targetName}`
    const exists = context.targetExisting.has(key)

    if (exists && targetMode === 'skip') {
      return { status: 'skipped', reason: t('目标表已存在') }
    }
    if (contentMode === 'data' && !exists) {
      return { status: 'failed', error: t('目标表不存在，仅数据模式需要先创建目标表') }
    }

    const meta = await dbGetTableMeta(dialog.sourceConnection, dialog.sourceDatabase, object.name)
    if (!meta.success || !meta.ddl) {
      return { status: 'failed', error: meta.error || t('无法读取源表结构') }
    }

    let created = false
    if (!exists) {
      const ddl = transformTableDdl(meta.ddl, {
        targetName,
        columnCase: columnNameCase,
        tableNameCase
      })
      const result = await dbExecuteQuery(dialog.targetConnection, ddl, [], {
        database: dialog.targetDatabase,
        timeout: targetTimeout
      })
      if (!result.success) {
        return { status: 'failed', error: result.error || t('创建目标表失败') }
      }
      created = true
      context.targetExisting.set(key, true)
    } else if (contentMode === 'structure') {
      return { status: 'skipped', reason: t('目标表已存在，仅结构模式不覆盖') }
    } else if (targetMode === 'truncate') {
      const result = await dbExecuteQuery(
        dialog.targetConnection,
        buildTruncateStatement(dialog.targetDatabase, targetName),
        [],
        { database: dialog.targetDatabase, timeout: targetTimeout }
      )
      if (!result.success) {
        return { status: 'failed', error: result.error || t('清空目标表失败') }
      }
    }

    if (contentMode === 'structure') {
      return { status: 'transferred', rows: 0, created }
    }

    const copied = await copyTableData(context, object.name, targetName, meta)
    if (copied.status === 'failed') return copied
    return { status: 'transferred', rows: copied.rows, created }
  }

  async function transferView(context, object) {
    const { dialog, contentMode, targetMode, tableNameCase, targetTimeout } = context
    const targetName = applyNameCase(object.name, tableNameCase)

    if (contentMode === 'data') {
      return { status: 'skipped', reason: t('视图不包含数据') }
    }
    if (context.targetExisting.has(`view:${targetName}`) && targetMode === 'skip') {
      return { status: 'skipped', reason: t('目标视图已存在') }
    }

    const definition = await dbGetObjectDefinition(dialog.sourceConnection, dialog.sourceDatabase, 'view', object.name)
    if (!definition.success || !definition.ddl) {
      return { status: 'failed', error: definition.error || t('读取视图定义失败') }
    }

    const ddl = transformViewDdl(definition.ddl, { targetName })
    const result = await dbExecuteQuery(dialog.targetConnection, ddl, [], {
      database: dialog.targetDatabase,
      timeout: targetTimeout
    })
    if (!result.success) {
      return { status: 'failed', error: result.error || t('创建目标视图失败') }
    }

    context.targetExisting.set(`view:${targetName}`, true)
    return { status: 'transferred', rows: 0 }
  }

  async function transferDefinitionObject(context, object) {
    const { dialog, contentMode, targetMode, targetTimeout } = context
    const label = getTransferTypeLabel(object.type)
    const key = transferObjectKey(object)

    if (contentMode === 'data') {
      return { status: 'skipped', reason: t('仅数据模式不传输{p0}', { p0: label }) }
    }
    if (context.targetExisting.has(key) && targetMode === 'skip') {
      return { status: 'skipped', reason: t('目标{p0}已存在', { p0: label }) }
    }

    const definition = await dbGetObjectDefinition(
      dialog.sourceConnection,
      dialog.sourceDatabase,
      object.type,
      object.name
    )
    if (!definition.success || !definition.ddl) {
      return { status: 'failed', error: definition.error || t('读取{p0}定义失败', { p0: label }) }
    }

    const ddl = stripDefiner(definition.ddl.trim().replace(/;\s*$/, ''))
    if (context.targetExisting.has(key)) {
      const dropped = await dbExecuteQuery(
        dialog.targetConnection,
        buildDropStatement(object.type, dialog.targetDatabase, object.name),
        [],
        { database: dialog.targetDatabase, timeout: targetTimeout }
      )
      if (!dropped.success) {
        return { status: 'failed', error: dropped.error || t('删除目标{p0}失败', { p0: label }) }
      }
    }

    const result = await dbExecuteQuery(dialog.targetConnection, ddl, [], {
      database: dialog.targetDatabase,
      timeout: targetTimeout
    })
    if (!result.success) {
      return { status: 'failed', error: result.error || t('创建目标{p0}失败', { p0: label }) }
    }

    context.targetExisting.set(key, true)
    return { status: 'transferred', rows: 0 }
  }

  return {
    resolveTransferTimeout,
    collectTargetObjects,
    copyTableData,
    transferTable,
    transferView,
    transferDefinitionObject
  }
}
