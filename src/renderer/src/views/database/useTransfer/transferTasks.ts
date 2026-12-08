// 传输任务历史：读取/保存/载入/删除 config.database.transfer_tasks 中的任务预设
import { t } from '@/i18n'
import { getConfig, patchConfig } from '@/ipc'
import { logError } from '@/utils/log'
import { normalizeTransferSettings, normalizeTransferTask, transferObjectKey } from '../transferPlan'

export function createTransferTasks({
  dataTransferDialog,
  api,
  activeConnections,
  clearTransferObjects,
  loadTransferDatabases,
  loadTransferObjects
}) {
  async function loadTransferTasks() {
    try {
      const config = await getConfig()
      const tasks = Array.isArray(config.database?.transfer_tasks) ? config.database.transfer_tasks : []
      dataTransferDialog.value.tasks = tasks.map(normalizeTransferTask).filter((task) => task.name)
    } catch (error) {
      logError('加载数据传输任务失败:', error)
    }
  }

  async function refreshTransferTasks() {
    await loadTransferTasks()
  }

  async function saveTransferTask() {
    const dialog = dataTransferDialog.value
    if (!dialog.sourceConnection || !dialog.sourceDatabase || !dialog.targetConnection || !dialog.targetDatabase) {
      dialog.error = t('请先选择源和目标连接、数据库')
      return
    }

    const suggestedName =
      dialog.sourceDatabase && dialog.targetDatabase
        ? `${dialog.sourceDatabase} → ${dialog.targetDatabase}`
        : t('数据传输任务')
    const name = await api.showPrompt('请输入传输任务名称：', suggestedName)
    const taskName = String(name || '').trim()
    if (!taskName) return

    const tasks = dialog.tasks.map(normalizeTransferTask)
    const index = tasks.findIndex((task) => task.name === taskName)
    if (index >= 0) {
      const overwrite = await api.showConfirm(t('任务「{p0}」已存在，是否覆盖？', { p0: taskName }), t('保存任务'))
      if (!overwrite) return
    }

    const task = { name: taskName, ...normalizeTransferSettings(dialog) }
    if (index >= 0) tasks[index] = task
    else tasks.push(task)

    try {
      const saved = await patchConfig({ database: { transfer_tasks: tasks } })
      if (saved === false) throw new Error(t('保存配置失败'))
      dialog.tasks = tasks
      await api.showMessage(t('传输任务已保存'), 'success')
    } catch (error) {
      dialog.error = t('保存任务失败: {p0}', { p0: error.message })
    }
  }

  async function applyTransferTask(task) {
    const dialog = dataTransferDialog.value
    if (dialog.transferring) return

    const settings = normalizeTransferTask(task)
    if (!settings.name) return

    const activeNames = new Set(activeConnections.value.map((conn) => conn.name))
    if (!activeNames.has(settings.sourceConnection) || !activeNames.has(settings.targetConnection)) {
      dialog.error = t('任务中的数据库连接未激活，请先连接后再载入任务')
      return
    }

    dialog.error = ''
    dialog.progress = ''
    dialog.summary = null
    dialog.sourceConnection = settings.sourceConnection
    dialog.targetConnection = settings.targetConnection
    dialog.sourceDatabase = ''
    dialog.targetDatabase = ''
    clearTransferObjects(dialog)

    await Promise.all([loadTransferDatabases('source', { autoSelect: false }), loadTransferDatabases('target')])

    if (dialog.sourceDatabases.includes(settings.sourceDatabase)) {
      dialog.sourceDatabase = settings.sourceDatabase
    }
    if (dialog.targetDatabases.includes(settings.targetDatabase)) {
      dialog.targetDatabase = settings.targetDatabase
    }

    Object.assign(dialog, {
      contentMode: settings.contentMode,
      targetMode: settings.targetMode,
      tableNameCase: settings.tableNameCase,
      columnNameCase: settings.columnNameCase,
      batchSize: settings.batchSize,
      timeoutMode: settings.timeoutMode,
      maskPresets: settings.maskPresets
    })

    if (!dialog.sourceDatabase) {
      dialog.error = t('任务中的源数据库不存在')
      return
    }

    await loadTransferObjects()
    const available = new Set(dialog.objects.map(transferObjectKey))
    dialog.selectedObjects = settings.selectedObjects.filter((key) => available.has(key))
    if (!dialog.targetDatabase) {
      dialog.error = t('任务中的目标数据库不存在')
    }
  }

  async function deleteTransferTask(task) {
    const dialog = dataTransferDialog.value
    const confirmed = await api.showConfirm(t('确定删除传输任务「{p0}」？', { p0: task.name }), t('删除任务'))
    if (!confirmed) return

    const tasks = dialog.tasks.filter((item) => item.name !== task.name)
    try {
      const saved = await patchConfig({ database: { transfer_tasks: tasks } })
      if (saved === false) throw new Error(t('保存配置失败'))
      dialog.tasks = tasks
      await api.showMessage(t('传输任务已删除'), 'success')
    } catch (error) {
      dialog.error = t('删除任务失败: {p0}', { p0: error.message })
    }
  }

  return { loadTransferTasks, refreshTransferTasks, saveTransferTask, applyTransferTask, deleteTransferTask }
}
