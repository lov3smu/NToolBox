// 数据导出流程：导出对话框、整表走主进程导出、当前结果集/选中行在渲染层按格式序列化
import { getLocale, t } from '@/i18n'
import { dbExportTableFile, dbSaveExportFile } from '@/ipc'
import { normalizeMaskPresetKeys } from '@shared/dataMasking'
import { normalizeReportOptions } from '@shared/databaseReport'
import { cloneFilterTree } from '../filterTree'
import { rowKeyFor } from '../rowEditing'
import { buildExportContent, EXPORT_FORMATS, timestamp } from './exportFormat'
import { loadStoredMaskPresets, storeMaskPresets } from './masking'

export function createExportFlow({ exportDialog, api, options, exportMaxRows }) {
  function selectedRowsOf(tab) {
    const selectedKeys = new Set(Object.keys(tab.selectedRows || {}))
    if (!selectedKeys.size) return []
    return (tab.queryResult?.rows || [])
      .filter((row) => {
        const key = rowKeyFor(tab.primaryKeys || [], row)
        return key && selectedKeys.has(key) && !tab.rowDeletes?.[key]
      })
      .map((row) => {
        const key = rowKeyFor(tab.primaryKeys || [], row)
        const values = key ? tab.rowEdits?.[key]?.values : null
        return values ? { ...row, ...values } : row
      })
  }

  function openExportDialog(tab, dialogOptions: { scope?: string } = {}) {
    if (!tab || (tab.type === 'query' && !tab.queryResult?.rows?.length)) {
      api.showMessage(t('没有可导出的查询结果'), 'warning')
      return
    }
    const hasSelection = tab.type === 'table' && selectedRowsOf(tab).length > 0
    const scope =
      dialogOptions.scope === 'selection' && hasSelection ? 'selection' : tab.type === 'table' ? 'all' : 'page'
    const reportDefaults = normalizeReportOptions({}, tab.queryResult?.fields || [], tab.queryResult?.rows || [])
    exportDialog.value = {
      show: true,
      tab,
      format: 'csv',
      scope,
      includeStructure: false,
      delimiter: options.exportDelimiter?.value || ',',
      encoding: options.exportEncoding?.value || 'utf8',
      header: options.exportHeader?.value !== false,
      maskPresets: loadStoredMaskPresets(),
      exporting: false,
      reportChartType: reportDefaults.chartType,
      reportLabelField: reportDefaults.labelField,
      reportValueField: reportDefaults.valueField,
      reportIncludeTable: reportDefaults.includeTable
    }
  }

  function closeExportDialog() {
    exportDialog.value.show = false
    exportDialog.value.tab = null
  }

  async function executeExport() {
    const dialog = exportDialog.value
    if (!dialog.tab || dialog.exporting) return
    const tab = dialog.tab
    const format = EXPORT_FORMATS.includes(dialog.format) ? dialog.format : 'csv'
    const extension = format === 'markdown' ? 'md' : format
    const maskPresets = normalizeMaskPresetKeys(dialog.maskPresets)
    storeMaskPresets(maskPresets)
    const csvOptions =
      format === 'csv'
        ? { delimiter: dialog.delimiter || ',', header: dialog.header !== false, encoding: dialog.encoding || 'utf8' }
        : {}
    const scope = format === 'html' && dialog.scope === 'all' ? 'page' : dialog.scope
    const reportOptions =
      format === 'html'
        ? {
            chartType: dialog.reportChartType,
            labelField: dialog.reportLabelField,
            valueField: dialog.reportValueField,
            includeTable: dialog.reportIncludeTable,
            locale: getLocale()
          }
        : {}

    dialog.exporting = true
    try {
      let rowCount = 0
      let truncated = false
      let filePath = ''

      const baseName = tab.tableName || 'query_result'
      const defaultName = `${baseName}_${timestamp()}.${extension}`

      if (tab.type === 'table' && scope === 'all') {
        const result = await dbExportTableFile(tab.connectionName, tab.database, tab.tableName, defaultName, {
          format,
          includeStructure: dialog.includeStructure,
          maskPresets,
          maxRows: exportMaxRows.value,
          filters: cloneFilterTree(tab.filters),
          search: tab.searchKeyword || '',
          sort: (tab.sorts || []).map((item) => ({ ...item })),
          ...csvOptions
        })
        if (result?.canceled) return
        if (!result?.success) {
          await api.showMessage(t('导出失败: ') + (result?.error || ''), 'error')
          return
        }
        rowCount = result.rowCount
        truncated = result.truncated
        filePath = result.filePath
      } else {
        const rowsOverride = scope === 'selection' ? selectedRowsOf(tab) : undefined
        if (rowsOverride && !rowsOverride.length) {
          await api.showMessage(t('没有可导出的查询结果'), 'warning')
          return
        }
        const built = buildExportContent(tab, format, maskPresets, csvOptions, rowsOverride, reportOptions)
        rowCount = built.rowCount
        const saveResult = await dbSaveExportFile(defaultName, built.content, format, {
          encoding: csvOptions.encoding
        })
        if (saveResult?.canceled) return
        if (saveResult?.error) {
          await api.showMessage(t('保存失败: ') + saveResult.error, 'error')
          return
        }
        filePath = saveResult.filePath
      }

      await api.showMessage(
        t('已导出 {p0} 行{p1}到: {p2}', {
          p0: rowCount,
          p1: truncated ? t('（数据量超过上限，已截断）') : '',
          p2: filePath
        }),
        'success'
      )
      closeExportDialog()
    } catch (error) {
      await api.showMessage(t('导出失败: ') + error.message, 'error')
    } finally {
      dialog.exporting = false
    }
  }

  return { openExportDialog, closeExportDialog, executeExport }
}
