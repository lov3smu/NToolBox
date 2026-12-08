// 数据传输的源/目标数据库列表与源对象浏览：加载、分组勾选、批量按名称选择
import { t } from '@/i18n'
import { dbQueryDatabases, dbQueryObjects } from '@/ipc'
import { normalizeTransferObjects, parseBulkObjectNames, transferObjectKey } from '../transferPlan'

export function createTransferObjects({ dataTransferDialog, api, selectedDatabase }) {
  function clearTransferObjects(dialog) {
    dialog.objects = []
    dialog.selectedObjects = []
    dialog.summary = null
  }

  async function loadTransferDatabases(side, options: any = {}) {
    const dialog = dataTransferDialog.value
    const connName = side === 'source' ? dialog.sourceConnection : dialog.targetConnection
    const listKey = side === 'source' ? 'sourceDatabases' : 'targetDatabases'
    const databaseKey = side === 'source' ? 'sourceDatabase' : 'targetDatabase'

    dialog[listKey] = []
    dialog[databaseKey] = ''
    dialog.error = ''
    if (side === 'source') clearTransferObjects(dialog)
    if (!connName) return

    dialog.loadingDatabases = true
    try {
      const result = await dbQueryDatabases(connName)
      if (!dialog.show) return
      if (!result.success) {
        dialog.error = result.error || t('读取数据库列表失败')
        return
      }
      dialog[listKey] = result.databases || []
      if (side === 'source' && options.autoSelect !== false && result.databases?.includes(selectedDatabase.value)) {
        dialog.sourceDatabase = selectedDatabase.value
        await loadTransferObjects()
      }
    } catch (error) {
      dialog.error = error.message
    } finally {
      dialog.loadingDatabases = false
    }
  }

  async function loadTransferObjects() {
    const dialog = dataTransferDialog.value
    clearTransferObjects(dialog)
    if (!dialog.sourceConnection || !dialog.sourceDatabase) return

    dialog.loadingObjects = true
    dialog.error = ''
    try {
      const result = await dbQueryObjects(dialog.sourceConnection, dialog.sourceDatabase)
      if (!dialog.show) return
      if (!result.success) {
        dialog.error = result.error || t('读取对象列表失败')
        return
      }
      dialog.objects = normalizeTransferObjects(result.items || [])
      dialog.selectedObjects = dialog.objects.map(transferObjectKey)
    } catch (error) {
      dialog.error = error.message
    } finally {
      dialog.loadingObjects = false
    }
  }

  function toggleTransferObject(key) {
    const list = dataTransferDialog.value.selectedObjects
    const index = list.indexOf(key)
    if (index >= 0) list.splice(index, 1)
    else list.push(key)
  }

  function toggleTransferGroup(type) {
    const dialog = dataTransferDialog.value
    const keys = dialog.objects.filter((item) => item.type === type).map(transferObjectKey)
    if (!keys.length) return

    const selected = new Set(dialog.selectedObjects)
    const allSelected = keys.every((key) => selected.has(key))
    for (const key of keys) {
      if (allSelected) selected.delete(key)
      else selected.add(key)
    }
    dialog.selectedObjects = dialog.objects.map(transferObjectKey).filter((key) => selected.has(key))
  }

  function toggleAllTransferObjects() {
    const dialog = dataTransferDialog.value
    dialog.selectedObjects =
      dialog.selectedObjects.length === dialog.objects.length ? [] : dialog.objects.map(transferObjectKey)
  }

  async function applyBulkTransferObjects() {
    const dialog = dataTransferDialog.value
    const { keys, unmatched } = parseBulkObjectNames(dialog.bulkText, dialog.objects)

    if (!keys.length) {
      dialog.error = unmatched.length
        ? t('未匹配到对象：{p0}', { p0: unmatched.slice(0, 5).join(t('、')) })
        : t('请输入要选择的对象名称')
      return
    }

    dialog.selectedObjects = keys
    dialog.bulkOpen = false
    dialog.bulkText = ''
    dialog.error = ''
    if (unmatched.length) {
      await api.showMessage(
        t('已选择 {p0} 个对象，未匹配 {p1} 个', { p0: keys.length, p1: unmatched.length }),
        'warning'
      )
    }
  }

  return {
    clearTransferObjects,
    loadTransferDatabases,
    loadTransferObjects,
    toggleTransferObject,
    toggleTransferGroup,
    toggleAllTransferObjects,
    applyBulkTransferObjects
  }
}
