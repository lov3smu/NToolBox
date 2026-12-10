export const DEFAULT_RESULT_COLUMN_WIDTH = 140
export const RESULT_ROW_SELECT_WIDTH = 40
export const RESULT_ROW_INDEX_WIDTH = 56
export const SEARCH_MATCH_LIMIT = 5000

export function rowNumberBase(currentPage, pageSize) {
  const page = Math.max(1, Math.floor(Number(currentPage) || 1))
  const size = Math.max(0, Math.floor(Number(pageSize) || 0))
  return (page - 1) * size
}

export function clampFrozenCount(count, columnCount, max = 6) {
  const limit = Math.min(max, Math.max(0, Math.floor(Number(columnCount) || 0)))
  return Math.min(Math.max(0, Math.floor(Number(count) || 0)), limit)
}

export function formatStatNumber(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return '0'
  return String(Math.round(number * 10000) / 10000)
}

export function buildRowJsonText(row, fieldNames, valueOf = (source, field) => source?.[field]) {
  const item: any = {}
  for (const field of fieldNames) item[field] = valueOf(row, field)
  return JSON.stringify(item, null, 2)
}

export function buildSelectionJsonText(rows, fieldNames, valueOf = (source, field) => source?.[field]) {
  const items = rows.map((row) => {
    const item: any = {}
    for (const field of fieldNames) item[field] = valueOf(row, field)
    return item
  })
  return JSON.stringify(items, null, 2)
}

function escapeMarkdownCell(value) {
  const text = value === null || value === undefined ? '' : String(value)
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>')
}

export function buildSelectionMarkdown(rows, fieldNames, valueOf = (source, field) => source?.[field]) {
  const header = `| ${fieldNames.map(escapeMarkdownCell).join(' | ')} |`
  const divider = `| ${fieldNames.map(() => '---').join(' | ')} |`
  const lines = rows.map(
    (row) => `| ${fieldNames.map((field) => escapeMarkdownCell(valueOf(row, field))).join(' | ')} |`
  )
  return [header, divider, ...lines].join('\n')
}

export function computeSelectionStats(rows, fieldNames, bounds, valueOf = (source, field) => source?.[field]) {
  if (!bounds) return null
  const rowCount = bounds.maxRow - bounds.minRow + 1
  const columnCount = bounds.maxColumn - bounds.minColumn + 1
  let numericCount = 0
  let sum = 0
  for (let rowIndex = bounds.minRow; rowIndex <= bounds.maxRow; rowIndex += 1) {
    const row = rows[rowIndex]
    if (!row) continue
    for (let columnIndex = bounds.minColumn; columnIndex <= bounds.maxColumn; columnIndex += 1) {
      const field = fieldNames[columnIndex]
      if (!field) continue
      const value = valueOf(row, field)
      if (value === null || value === undefined || typeof value === 'object' || typeof value === 'boolean') continue
      const text = typeof value === 'string' ? value.trim() : String(value)
      if (text === '') continue
      const number = Number(text)
      if (!Number.isFinite(number)) continue
      numericCount += 1
      sum += number
    }
  }
  return {
    rowCount,
    columnCount,
    cells: rowCount * columnCount,
    numericCount,
    sum,
    average: numericCount ? sum / numericCount : 0
  }
}

export function findSearchMatches(rows, fieldNames, term, textOf, { maxHits = SEARCH_MATCH_LIMIT } = {}) {
  const matchedRows = new Set()
  const hitFields = new Map()
  const list: any[] = []
  let truncated = false
  const keyword = String(term || '')
    .trim()
    .toLowerCase()
  if (!keyword) return { matchedRows, hitFields, list, truncated }
  for (const row of rows) {
    for (const field of fieldNames) {
      const text = textOf(row, field)
      if (!text || !String(text).toLowerCase().includes(keyword)) continue
      matchedRows.add(row)
      if (!hitFields.has(row)) hitFields.set(row, new Set())
      hitFields.get(row).add(field)
      if (list.length < maxHits) list.push({ row, field })
      else truncated = true
    }
  }
  return { matchedRows, hitFields, list, truncated }
}
