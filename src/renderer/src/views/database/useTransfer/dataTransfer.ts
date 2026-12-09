// 数据传输对话框：生命周期、源/目标互换、按对象类型分发到传输执行引擎并汇总结果
import { t } from '@/i18n'
import { dbQueryObjects } from '@/ipc'
import {
  DEFAULT_BATCH_SIZE,
  getTransferTypeLabel,
  normalizeTransferSettings,
  sortTransferObjects,
  transferObjectKey
} from '../transferPlan'

export function createDataTransfer({
  dataTransferDialog,
  api,
  activeConnections,
  selectedConnection,
  options,
  transferObjects,
  transferTasks,
  transferEngine
}) {
  const { clearTransferObjects, loadTransferDatabases, loadTransferObjects } = transferObjects
  const { loadTransferTasks } = transferTasks
  const { resolveTransferTimeout, collectTargetObjects, transferTable, transferView, transferDefinitionObject } =
    transferEngine

  async function openDataTransferDialog() {
    const active = activeConnections.value
    const preferred = active.find((conn) => conn.name === selectedConnection.value?.name)
    const sourceConnection = preferred?.name || active[0]?.name || ''
    const previousTasks = dataTransferDialog.value.tasks || []

    dataTransferDialog.value = {
      show: true,
      sourceConnection,
      sourceDatabase: '',
      targetConnection: sourceConnection,
      targetDatabase: '',
      sourceDatabases: [],
      targetDatabases: [],
      objects: [],
      selectedObjects: [],
      objectKeyword: '',
      bulkOpen: false,
      bulkText: '',
      loadingDatabases: false,
      loadingObjects: false,
      transferring: false,
      progress: '',
      error: '',
      summary: null,
      contentMode: 'all',
      targetMode: 'append',
      tableNameCase: 'keep',
      columnNameCase: 'keep',
      batchSize: options.defaultBatchSize?.value ?? DEFAULT_BATCH_SIZE,
      timeoutMode: 'inherit',
      maskPresets: [],
      tasks: previousTasks,
      taskKeyword: ''
    }

    loadTransferTasks()
    if (!active.length) {
      dataTransferDialog.value.error = t('暂无已连接的数据库，请先连接后再传输')
      return
    }

    await Promise.all([loadTransferDatabases('source'), loadTransferDatabases('target')])
  }

  function closeDataTransferDialog() {
    if (dataTransferDialog.value.transferring) return
    dataTransferDialog.value.show = false
  }

  async function swapTransferSides() {
    const dialog = dataTransferDialog.value
    if (dialog.transferring) return

    const sourceDatabase = dialog.targetDatabase
    const targetDatabase = dialog.sourceDatabase
    const sourceConnection = dialog.targetConnection
    const targetConnection = dialog.sourceConnection

    dialog.sourceConnection = sourceConnection
    dialog.targetConnection = targetConnection
    dialog.sourceDatabase = ''
    dialog.targetDatabase = ''
    dialog.error = ''
    clearTransferObjects(dialog)

    await Promise.all([loadTransferDatabases('source', { autoSelect: false }), loadTransferDatabases('target')])

    if (sourceDatabase && dialog.sourceDatabases.includes(sourceDatabase)) {
      dialog.sourceDatabase = sourceDatabase
      await loadTransferObjects()
    }
    if (targetDatabase && dialog.targetDatabases.includes(targetDatabase)) {
      dialog.targetDatabase = targetDatabase
    }
  }

  async function executeDataTransfer() {
    const dialog = dataTransferDialog.value
    if (dialog.transferring) return

    if (!dialog.sourceConnection || !dialog.sourceDatabase || !dialog.targetConnection || !dialog.targetDatabase) {
      dialog.error = t('请选择源和目标连接、数据库')
      return
    }
    if (dialog.sourceConnection === dialog.targetConnection && dialog.sourceDatabase === dialog.targetDatabase) {
      dialog.error = t('源数据库和目标数据库不能相同')
      return
    }

    const selected = new Set(dialog.selectedObjects)
    const objects = sortTransferObjects(dialog.objects.filter((item) => selected.has(transferObjectKey(item))))
    if (!objects.length) {
      dialog.error = t('请至少选择一个传输对象')
      return
    }

    const settings = normalizeTransferSettings(dialog)
    const sourceTimeout = resolveTransferTimeout(dialog, dialog.sourceConnection, 'read')
    const targetTimeout = resolveTransferTimeout(dialog, dialog.targetConnection, 'write')

    dialog.transferring = true
    dialog.error = ''
    dialog.progress = ''
    dialog.summary = null

    const summary = { transferred: [], skipped: [], failed: [] }
    let started = false
    const context = {
      dialog,
      contentMode: settings.contentMode,
      targetMode: settings.targetMode,
      tableNameCase: settings.tableNameCase,
      columnNameCase: settings.columnNameCase,
      batchSize: settings.batchSize,
      maskPresets: settings.maskPresets,
      sourceTimeout,
      targetTimeout,
      targetExisting: new Map(),
      currentLabel: ''
    }

    try {
      const targetResult = await dbQueryObjects(dialog.targetConnection, dialog.targetDatabase)
      if (!targetResult.success) {
        dialog.error = targetResult.error || t('读取目标数据库对象失败')
        return
      }
      context.targetExisting = collectTargetObjects(targetResult)
      started = true

      for (let index = 0; index < objects.length; index++) {
        const object = objects[index]
        const label = `${getTransferTypeLabel(object.type)} ${object.name}`
        context.currentLabel = label
        dialog.progress = t('正在传输 {p0}/{p1}：{p2}', { p0: index + 1, p1: objects.length, p2: label })

        let result
        if (object.type === 'table') result = await transferTable(context, object)
        else if (object.type === 'view') result = await transferView(context, object)
        else result = await transferDefinitionObject(context, object)

        if (result.status === 'transferred') {
          summary.transferred.push({ type: object.type, name: object.name, rows: result.rows || 0 })
        } else if (result.status === 'skipped') {
          summary.skipped.push({ type: object.type, name: object.name, reason: result.reason || t('已跳过') })
        } else {
          summary.failed.push({
            type: object.type,
            name: object.name,
            error: result.error || t('传输失败'),
            rows: result.rows || 0
          })
        }
      }
    } catch (error) {
      dialog.error = error.message
    } finally {
      dialog.transferring = false
      dialog.progress = ''
      if (started) dialog.summary = summary
      if (summary.transferred.length) {
        await api.loadDatabaseObjects(dialog.targetConnection, dialog.targetDatabase, { force: true })
      }
      if (started) {
        await api.showMessage(
          t('数据传输完成：成功 {p0}，跳过 {p1}，失败 {p2}', {
            p0: summary.transferred.length,
            p1: summary.skipped.length,
            p2: summary.failed.length
          }),
          summary.failed.length ? 'warning' : 'success'
        )
      }
    }
  }

  return { openDataTransferDialog, closeDataTransferDialog, swapTransferSides, executeDataTransfer }
}
