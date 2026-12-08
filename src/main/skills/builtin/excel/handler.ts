import fs from 'node:fs'
import path from 'node:path'
import ExcelJS from 'exceljs'

function resolveOutput(context, rawPath) {
  const root = typeof context?.workspacePath === 'string' ? context.workspacePath.trim() : ''
  if (!root) throw new Error('请先绑定工作区，Office 产物必须写入工作区')
  const relative = String(rawPath || '')
    .trim()
    .replace(/\\/g, '/')
  if (!relative || relative.startsWith('/') || /^[a-zA-Z]:/.test(relative))
    throw new Error('file_path 必须是工作区内的相对路径')
  const normalized = relative.toLowerCase().endsWith('.xlsx') ? relative : relative + '.xlsx'
  const target = path.resolve(root, normalized)
  const inside =
    typeof context?.isPathWithinBase === 'function'
      ? context.isPathWithinBase(target, root)
      : target.startsWith(root + path.sep)
  if (!inside) throw new Error('file_path 超出工作区范围')
  return { target, relative: path.relative(root, target).split(path.sep).join('/') }
}

function text(value) {
  return String(value ?? '').trim()
}

function safeSheetName(value, index) {
  const name = text(value)
    .replace(/[\\/*?:[\]]/g, '_')
    .slice(0, 31)
  return name || `Sheet${index + 1}`
}

function normalizeColumns(sheet, rows) {
  const source = Array.isArray(sheet?.columns) ? sheet.columns : []
  if (source.length) {
    return source.map((column) => {
      if (typeof column === 'string') return { header: column, key: column, width: 18 }
      return {
        header: text(column?.header) || text(column?.key),
        key: text(column?.key) || text(column?.header),
        width: Number(column?.width) || 18
      }
    })
  }
  const first = rows.find((row) => row && typeof row === 'object' && !Array.isArray(row))
  return first ? Object.keys(first).map((key) => ({ header: key, key, width: 18 })) : []
}

export default async function handler(params, context) {
  try {
    const { target, relative } = resolveOutput(context, params.file_path)
    const sheets = Array.isArray(params.sheets) ? params.sheets : []
    if (!sheets.length) return { success: false, error: '请提供至少一个工作表' }
    const workbook = new ExcelJS.Workbook()
    workbook.creator = 'NToolBox'
    workbook.created = new Date()

    for (const [index, sheet] of sheets.entries()) {
      const rows = Array.isArray(sheet?.rows) ? sheet.rows : []
      const columns = normalizeColumns(sheet, rows)
      const worksheet = workbook.addWorksheet(safeSheetName(sheet?.name, index))
      if (columns.length) {
        worksheet.columns = columns
        worksheet.getRow(1).font = { bold: true }
      }
      for (const row of rows) worksheet.addRow(row)
      worksheet.views = [{ state: 'frozen', ySplit: columns.length ? 1 : 0 }]
    }

    await fs.promises.mkdir(path.dirname(target), { recursive: true })
    await workbook.xlsx.writeFile(target)
    const stat = await fs.promises.stat(target)
    return {
      success: true,
      content: `Excel 工作簿已生成：${relative}`,
      metadata: { files: [relative], bytes: stat.size, format: 'xlsx' }
    }
  } catch (error) {
    return { success: false, error: error?.message || String(error) }
  }
}
