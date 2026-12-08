// 数据导入流程：CSV/JSON 解析（含分隔符探测）、文件与剪贴板读取、列名映射与写入
import { t } from '@/i18n'
import { clipboardReadText, dbImportRows, dbSelectImportFile } from '@/api'

function detectDelimiter(line) {
  const candidates = [',', ';', '\t']
  let best = ','
  let bestCount = -1
  for (const delimiter of candidates) {
    let inQuotes = false
    let count = 0
    for (const char of line) {
      if (char === '"') inQuotes = !inQuotes
      else if (char === delimiter && !inQuotes) count++
    }
    if (count > bestCount) {
      best = delimiter
      bestCount = count
    }
  }
  return best
}

function parseCsv(text, delimiter = ',') {
  const source = text.replace(/^\uFEFF/, '')
  const sep = delimiter || detectDelimiter(source.split(/\r?\n/, 1)[0] || '')
  const rows: any[] = []
  let row: any[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < source.length; i++) {
    const char = source[i]

    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += char
      }
      continue
    }

    if (char === '"') {
      inQuotes = true
    } else if (char === sep) {
      row.push(field)
      field = ''
    } else if (char === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (char !== '\r') {
      field += char
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }

  return rows.filter((item) => item.some((cell) => String(cell).trim() !== ''))
}

function parseImportContent(content, format) {
  if (format === 'json') {
    const parsed = JSON.parse(content)
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.data)
        ? parsed.data
        : Array.isArray(parsed?.rows)
          ? parsed.rows
          : []
    if (!list.length) throw new Error(t('JSON 中未找到数据数组'))
    return list.filter((item) => item && typeof item === 'object' && !Array.isArray(item))
  }

  const rows = parseCsv(content)
  if (rows.length < 2) throw new Error(t('CSV 文件为空或缺少数据行'))
  const seen = new Map()
  const headers = rows[0].map((header, index) => {
    const name = String(header || '').trim() || `column_${index + 1}`
    const count = seen.get(name) || 0
    seen.set(name, count + 1)
    return count === 0 ? name : `${name}_${count + 1}`
  })

  return rows.slice(1).map((row) => {
    const item: any = {}
    headers.forEach((header, index) => {
      item[header] = row[index] === undefined ? '' : row[index]
    })
    return item
  })
}

// 导入列映射：按表字段名匹配文件表头，未匹配列在写入时忽略
function buildImportMapping(tab, headers) {
  const columns = tab?.columns || []
  return headers.map((header) => {
    const matched = columns.find(
      (column) => column.name === header || column.name.toLowerCase() === String(header).toLowerCase()
    )
    return { header, column: matched?.name || '', matched: Boolean(matched) }
  })
}

export function createImportFlow({ importDialog, api, options }) {
  function openImportDialog(tab) {
    if (!tab || tab.isView) {
      api.showMessage(t('视图不支持导入数据'), 'warning')
      return
    }
    importDialog.value = {
      show: true,
      tab,
      format: 'csv',
      encoding: options.importEncoding?.value || 'auto',
      transaction: options.importTransaction?.value !== false,
      filePath: '',
      fileName: '',
      headers: [],
      mapping: [],
      rows: [],
      error: '',
      importing: false
    }
  }

  function closeImportDialog() {
    importDialog.value.show = false
    importDialog.value.rows = []
    importDialog.value.mapping = []
    importDialog.value.tab = null
  }

  function applyImportContent(content, label, filePath = '') {
    const dialog = importDialog.value
    const rows = parseImportContent(content || '', dialog.format)
    const headers = Array.from(
      rows.reduce((set, row) => {
        Object.keys(row).forEach((key) => set.add(key))
        return set
      }, new Set())
    )

    dialog.filePath = filePath
    dialog.fileName = label
    dialog.headers = headers
    dialog.rows = rows
    dialog.mapping = buildImportMapping(dialog.tab, headers)
  }

  async function selectImportFile(format) {
    const dialog = importDialog.value
    if (!dialog.tab) return

    dialog.format = format || dialog.format
    dialog.error = ''

    try {
      const result = await dbSelectImportFile(dialog.format, dialog.encoding)
      if (!result || result.canceled) return
      if (result.error) {
        dialog.error = result.error
        return
      }

      applyImportContent(result.content, result.filePath.split(/[\\/]/).pop(), result.filePath)
    } catch (error) {
      dialog.error = error.message
      dialog.rows = []
      dialog.headers = []
      dialog.mapping = []
    }
  }

  async function pasteImportClipboard() {
    const dialog = importDialog.value
    if (!dialog.tab) return
    dialog.error = ''

    try {
      const result = await clipboardReadText()
      if (!result?.success) {
        dialog.error = result?.error || t('读取剪贴板失败')
        return
      }
      if (!String(result.text || '').trim()) {
        dialog.error = t('剪贴板中没有文本内容')
        return
      }
      applyImportContent(result.text, t('剪贴板内容'))
    } catch (error) {
      dialog.error = error.message
    }
  }

  function getImportMapping() {
    const dialog = importDialog.value
    if (dialog.mapping?.length) return dialog.mapping
    return buildImportMapping(dialog.tab, dialog.headers)
  }

  function setImportMappingColumn(index, column) {
    const item = importDialog.value.mapping[index]
    if (!item) return
    item.column = column
    item.matched = Boolean(column)
  }

  function getMatchedImportRows() {
    const dialog = importDialog.value
    const mapping = getImportMapping().filter((item) => item.matched)
    const rows: any[] = []

    for (const row of dialog.rows) {
      const values: any = {}
      for (const item of mapping) {
        const raw = row[item.header]
        values[item.column] = raw === '' || raw === undefined ? null : raw
      }
      if (Object.keys(values).length > 0) rows.push(values)
    }

    return { rows, unmatched: getImportMapping().filter((item) => !item.matched) }
  }

  async function executeImport() {
    const dialog = importDialog.value
    if (!dialog.tab || dialog.importing) return
    const { rows, unmatched } = getMatchedImportRows()

    if (!rows.length) {
      dialog.error = t('没有可导入的数据行，请检查列名是否与表字段匹配')
      return
    }

    dialog.importing = true
    dialog.error = ''
    const tab = dialog.tab

    try {
      const result = await dbImportRows(tab.connectionName, tab.database, tab.tableName, rows, {
        transaction: dialog.transaction !== false
      })
      if (!result.success) {
        dialog.error =
          dialog.transaction !== false
            ? t('导入失败，已回滚本次写入: {p0}', { p0: result.error })
            : t('导入失败，已写入的部分数据不会回滚: {p0}', { p0: result.error })
        return
      }
      const inserted = result.inserted || rows.length

      await api.showMessage(
        unmatched.length
          ? t('导入完成，共写入 {count} 行，忽略 {unmatched} 个未匹配列', {
              count: inserted,
              unmatched: unmatched.length
            })
          : t('导入完成，共写入 {count} 行', { count: inserted }),
        'success'
      )
      closeImportDialog()
      await api.executeTableQuery(tab, 1)
      await api.loadDatabaseObjects(tab.connectionName, tab.database, { force: true })
    } catch (error) {
      dialog.error = error.message
    } finally {
      dialog.importing = false
    }
  }

  return {
    openImportDialog,
    closeImportDialog,
    selectImportFile,
    pasteImportClipboard,
    getImportMapping,
    setImportMappingColumn,
    getMatchedImportRows,
    executeImport
  }
}
