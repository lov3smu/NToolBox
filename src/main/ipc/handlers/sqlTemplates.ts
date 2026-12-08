// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import fs from 'node:fs'
import path from 'node:path'
import { dialog } from 'electron'
import { IPC_CHANNELS } from '../../../shared/ipc'
import { t } from '../../services/i18n'
import { log } from '../../utils'
import { getMainWindow } from '../../windows/index'
import {
  exportSqlTemplates,
  generateSqlTemplate,
  importSqlTemplates,
  listSqlTemplates,
  removeSqlTemplate,
  saveSqlTemplate,
  setSqlTemplateStatus
} from '../../services/templates/sqlTemplates'
import { inferSqlTemplateValues, learnSqlTemplate } from '../../services/templates/sqlLearning'

const IMPORT_MAX_BYTES = 2 * 1024 * 1024

function parentWindow() {
  const window = getMainWindow()
  return window && !window.isDestroyed() ? window : undefined
}

function exportFileName() {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  return `sql-templates-${date}.json`
}

export function registerSqlTemplateHandlers(handle) {
  handle(IPC_CHANNELS.sqlTemplatesList, async (_event, options: any = {}) => {
    return listSqlTemplates(options && typeof options === 'object' ? options : {})
  })

  handle(IPC_CHANNELS.sqlTemplateSave, async (_event, template, options: any = {}) => {
    return saveSqlTemplate(template, { allowDuplicate: options?.allowDuplicate === true })
  })

  handle(IPC_CHANNELS.sqlTemplateRemove, async (_event, id) => {
    return removeSqlTemplate(id)
  })

  handle(IPC_CHANNELS.sqlTemplateSetStatus, async (_event, id, status) => {
    return setSqlTemplateStatus(id, status)
  })

  handle(IPC_CHANNELS.sqlTemplateGenerate, async (_event, payload: any = {}) => {
    const id = typeof payload?.id === 'string' ? payload.id : ''
    if (!id) return { success: false, error: t('缺少模板 ID') }
    let values = payload?.values && typeof payload.values === 'object' ? { ...payload.values } : {}
    let inferred = null
    if (payload?.intent) {
      const result = await inferSqlTemplateValues({
        templateId: id,
        intent: payload.intent,
        connection: payload.connection || '',
        database: payload.database || '',
        table: payload.table || ''
      })
      if (!result.success) return result
      values = { ...result.values, ...values }
      inferred = result.values
    }
    const result = await generateSqlTemplate({ id, values, allowDraft: payload?.allowDraft === true })
    return inferred ? { ...result, inferred } : result
  })

  handle(IPC_CHANNELS.sqlTemplateLearn, async (_event, payload: any = {}) => {
    return learnSqlTemplate(payload && typeof payload === 'object' ? payload : {})
  })

  handle(IPC_CHANNELS.sqlTemplateInfer, async (_event, payload: any = {}) => {
    return inferSqlTemplateValues(payload && typeof payload === 'object' ? payload : {})
  })

  handle(IPC_CHANNELS.sqlTemplateExport, async (_event, ids: any[] = []) => {
    const result = await dialog.showSaveDialog(parentWindow(), {
      title: t('导出 SQL 模板'),
      defaultPath: exportFileName(),
      filters: [{ name: t('SQL 模板文件'), extensions: ['json'] }]
    })
    if (result.canceled || !result.filePath) return { success: false, canceled: true }
    const data = await exportSqlTemplates(Array.isArray(ids) ? ids : [])
    try {
      await fs.promises.writeFile(result.filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
      return { success: true, filePath: result.filePath, count: data.templates.length }
    } catch (error) {
      log.error('导出 SQL 模板失败:', error)
      return { success: false, error: t('写入文件失败：{p0}', { p0: error.message }) }
    }
  })

  handle(IPC_CHANNELS.sqlTemplateImport, async () => {
    const result = await dialog.showOpenDialog(parentWindow(), {
      title: t('导入 SQL 模板'),
      properties: ['openFile'],
      filters: [{ name: t('SQL 模板文件'), extensions: ['json'] }]
    })
    if (result.canceled || !result.filePaths[0]) return { success: false, canceled: true }
    const filePath = result.filePaths[0]
    try {
      const stat = await fs.promises.stat(filePath)
      if (stat.size > IMPORT_MAX_BYTES) return { success: false, error: t('导入文件过大') }
      const raw = await fs.promises.readFile(filePath, 'utf8')
      const imported = await importSqlTemplates(JSON.parse(raw))
      return { ...imported, filePath, fileName: path.basename(filePath) }
    } catch (error) {
      log.error('导入 SQL 模板失败:', error)
      return { success: false, error: t('导入失败：{p0}', { p0: error.message }) }
    }
  })
}
