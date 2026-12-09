export const DATABASE_PAGE_SIZE_OPTIONS = Object.freeze([
  { value: 50, label: '50 行', hint: '每次加载更少数据，切换更快' },
  { value: 100, label: '100 行（默认）', hint: '默认分页大小' },
  { value: 200, label: '200 行', hint: '一屏查看更多数据' },
  { value: 500, label: '500 行', hint: '大表浏览时减少翻页' }
])

export const DATABASE_PAGE_SIZES = DATABASE_PAGE_SIZE_OPTIONS.map((option) => option.value)
export const DEFAULT_DATABASE_PAGE_SIZE = 100

export const DATABASE_REFRESH_INTERVAL_OPTIONS = Object.freeze([
  { value: 0, label: '关闭', hint: '不自动刷新，仅手动刷新实例状态与会话' },
  { value: 2, label: '2 秒', hint: '实时性最好，查询频次最高' },
  { value: 5, label: '5 秒（默认）', hint: '兼顾实时性与负载' },
  { value: 10, label: '10 秒', hint: '降低对数据库的轮询压力' }
])

export const DATABASE_REFRESH_INTERVALS = DATABASE_REFRESH_INTERVAL_OPTIONS.map((option) => option.value)
export const DEFAULT_DATABASE_REFRESH_INTERVAL = 5

export const DATABASE_TRANSFER_BATCH_SIZE_OPTIONS = Object.freeze([
  { value: 100, label: '100 行/批', hint: '小批量最稳，适合跨网络或宽表传输' },
  { value: 500, label: '500 行/批', hint: '兼顾稳定性与速度' },
  { value: 1000, label: '1000 行/批（默认）', hint: '默认批量，适合多数表' },
  { value: 2000, label: '2000 行/批', hint: '大表提速，注意目标库 max_allowed_packet' },
  { value: 5000, label: '5000 行/批', hint: '仅建议局域网传输，内存占用较高' }
])

export const DATABASE_TRANSFER_BATCH_SIZES = DATABASE_TRANSFER_BATCH_SIZE_OPTIONS.map((option) => option.value)
export const DEFAULT_DATABASE_TRANSFER_BATCH_SIZE = 1000

export const DATABASE_HISTORY_LIMIT_OPTIONS = Object.freeze([
  { value: 50, label: '50 条', hint: '占用最少，适合低频查询' },
  { value: 100, label: '100 条', hint: '只保留最近常用的查询' },
  { value: 200, label: '200 条（默认）', hint: '默认条数，超出后清理最早记录' },
  { value: 500, label: '500 条', hint: '高频查询时保留更多历史' }
])

export const DATABASE_HISTORY_LIMITS = DATABASE_HISTORY_LIMIT_OPTIONS.map((option) => option.value)
export const DEFAULT_DATABASE_HISTORY_LIMIT = 200

export const DATABASE_QUERY_TIMEOUT_OPTIONS = Object.freeze([
  { value: 0, label: '不限制（默认）', hint: '长查询不会被中断，需要时可手动取消' },
  { value: 30, label: '30 秒', hint: '快速失败，适合交互式查询' },
  { value: 60, label: '60 秒', hint: '多数查询足够，避免长时间占用连接' },
  { value: 120, label: '120 秒', hint: '适合报表与批量统计查询' },
  { value: 300, label: '300 秒', hint: '仅建议对可信的大型查询使用' }
])

export const DATABASE_QUERY_TIMEOUTS = DATABASE_QUERY_TIMEOUT_OPTIONS.map((option) => option.value)
export const DEFAULT_DATABASE_QUERY_TIMEOUT = 0

export const DATABASE_QUERY_LIMIT_OPTIONS = Object.freeze([
  { value: 100, label: '100 行', hint: '自动追加 LIMIT 时只取少量数据' },
  { value: 500, label: '500 行', hint: '快速预览小结果集' },
  { value: 1000, label: '1000 行（默认）', hint: '默认自动 LIMIT 行数' },
  { value: 2000, label: '2000 行', hint: '更大的预览范围' },
  { value: 5000, label: '5000 行', hint: '适合宽表以外的中等结果集' },
  { value: 10000, label: '10000 行', hint: '大结果集预览，渲染压力较高' }
])

export const DATABASE_QUERY_LIMITS = DATABASE_QUERY_LIMIT_OPTIONS.map((option) => option.value)
export const DEFAULT_DATABASE_QUERY_LIMIT = 1000

// 单次查询返回渲染进程的硬上限：超过后截断并标记，避免超大结果拖垮界面
export const DATABASE_RESULT_ROW_LIMIT = 20000

export function capResultRows(rows, limit = DATABASE_RESULT_ROW_LIMIT) {
  if (!Array.isArray(rows)) return { rows, truncated: false, fetchedRows: 0 }
  if (limit <= 0 || rows.length <= limit) return { rows, truncated: false, fetchedRows: rows.length }
  return { rows: rows.slice(0, limit), truncated: true, fetchedRows: rows.length }
}

export const DATABASE_EXPORT_ROWS_OPTIONS = Object.freeze([
  { value: 10000, label: '10000 行', hint: '小文件，适合快速分享' },
  { value: 100000, label: '100000 行（默认）', hint: '默认导出上限，超出部分截断' },
  { value: 500000, label: '500000 行', hint: '较大文件，导出耗时更长' },
  { value: 1000000, label: '1000000 行', hint: '超大导出，注意磁盘空间' }
])

export const DATABASE_EXPORT_ROWS = DATABASE_EXPORT_ROWS_OPTIONS.map((option) => option.value)
export const DEFAULT_DATABASE_EXPORT_ROWS = 100000

export const DATABASE_AUDIT_MAX_MB_OPTIONS = Object.freeze([
  { value: 1, label: '1 MB', hint: '占用最少，保留最近操作' },
  { value: 2, label: '2 MB', hint: '轻量记录' },
  { value: 5, label: '5 MB（默认）', hint: '默认上限，超出后清理最旧记录' },
  { value: 10, label: '10 MB', hint: '保留更久的操作日志' },
  { value: 20, label: '20 MB', hint: '高频操作时减少清理' }
])

export const DATABASE_AUDIT_MAX_MBS = DATABASE_AUDIT_MAX_MB_OPTIONS.map((option) => option.value)
export const DEFAULT_DATABASE_AUDIT_MAX_MB = 5

export const DATABASE_NULL_TEXT_OPTIONS = Object.freeze([
  { value: 'NULL', label: 'NULL', hint: '空值显示为 NULL 文本' },
  { value: 'blank', label: '留空', hint: '空值显示为空单元格' },
  { value: 'dash', label: '短横线', hint: '空值显示为 —' }
])

export const DATABASE_NULL_TEXTS = DATABASE_NULL_TEXT_OPTIONS.map((option) => option.value)
export const DEFAULT_DATABASE_NULL_TEXT = 'NULL'

export const DATABASE_DATE_FORMAT_OPTIONS = Object.freeze([
  { value: 'standard', label: '标准（YYYY-MM-DD HH:mm:ss）', hint: '统一显示为完整日期时间' },
  { value: 'date', label: '仅日期（YYYY-MM-DD）', hint: '日期时间只显示日期部分' },
  { value: 'local', label: '本地化格式', hint: '按系统区域设置显示日期时间' }
])

export const DATABASE_DATE_FORMATS = DATABASE_DATE_FORMAT_OPTIONS.map((option) => option.value)
export const DEFAULT_DATABASE_DATE_FORMAT = 'standard'

export const DATABASE_ROW_DENSITY_OPTIONS = Object.freeze([
  { value: 'comfortable', label: '宽松（默认）', hint: '行高与内边距更舒展' },
  { value: 'compact', label: '紧凑', hint: '一屏显示更多行' }
])

export const DATABASE_ROW_DENSITIES = DATABASE_ROW_DENSITY_OPTIONS.map((option) => option.value)
export const DEFAULT_DATABASE_ROW_DENSITY = 'comfortable'

export const DATABASE_EXPORT_DELIMITER_OPTIONS = Object.freeze([
  { value: ',', label: '逗号（,）', hint: '标准 CSV 分隔符' },
  { value: ';', label: '分号（;）', hint: '兼容部分区域设置的 Excel' },
  { value: '\t', label: '制表符（Tab）', hint: 'TSV 风格，表格软件可自动分列' },
  { value: '|', label: '竖线（|）', hint: '避免与数据中的逗号冲突' }
])

export const DATABASE_EXPORT_DELIMITERS = DATABASE_EXPORT_DELIMITER_OPTIONS.map((option) => option.value)
export const DEFAULT_DATABASE_EXPORT_DELIMITER = ','

export const DATABASE_EXPORT_ENCODING_OPTIONS = Object.freeze([
  { value: 'utf8', label: 'UTF-8（默认）', hint: '通用编码，不带 BOM' },
  { value: 'utf8bom', label: 'UTF-8 带 BOM', hint: 'Excel 直接打开中文不乱码' }
])

export const DATABASE_EXPORT_ENCODINGS = DATABASE_EXPORT_ENCODING_OPTIONS.map((option) => option.value)
export const DEFAULT_DATABASE_EXPORT_ENCODING = 'utf8'

export const DATABASE_IMPORT_ENCODING_OPTIONS = Object.freeze([
  { value: 'auto', label: '自动识别（默认）', hint: '按 BOM 识别 UTF-8 / UTF-16LE，否则按 UTF-8' },
  { value: 'utf8', label: 'UTF-8', hint: '始终按 UTF-8 解码' },
  { value: 'utf16le', label: 'UTF-16LE', hint: '适合从 Excel 另存为 Unicode 文本的文件' }
])

export const DATABASE_IMPORT_ENCODINGS = DATABASE_IMPORT_ENCODING_OPTIONS.map((option) => option.value)
export const DEFAULT_DATABASE_IMPORT_ENCODING = 'auto'

export function normalizeDatabasePageSize(value = undefined) {
  const num = Number(value)
  return DATABASE_PAGE_SIZES.includes(num) ? num : DEFAULT_DATABASE_PAGE_SIZE
}

export function normalizeDatabaseNullText(value = undefined) {
  return DATABASE_NULL_TEXTS.includes(value) ? value : DEFAULT_DATABASE_NULL_TEXT
}

export function normalizeDatabaseDateFormat(value = undefined) {
  return DATABASE_DATE_FORMATS.includes(value) ? value : DEFAULT_DATABASE_DATE_FORMAT
}

export function normalizeDatabaseRowDensity(value = undefined) {
  return DATABASE_ROW_DENSITIES.includes(value) ? value : DEFAULT_DATABASE_ROW_DENSITY
}

export function normalizeDatabaseExportDelimiter(value = undefined) {
  return DATABASE_EXPORT_DELIMITERS.includes(value) ? value : DEFAULT_DATABASE_EXPORT_DELIMITER
}

export function normalizeDatabaseExportEncoding(value = undefined) {
  return DATABASE_EXPORT_ENCODINGS.includes(value) ? value : DEFAULT_DATABASE_EXPORT_ENCODING
}

export function normalizeDatabaseImportEncoding(value = undefined) {
  return DATABASE_IMPORT_ENCODINGS.includes(value) ? value : DEFAULT_DATABASE_IMPORT_ENCODING
}

export function normalizeDatabaseRefreshInterval(value = undefined) {
  if (value === null || value === undefined || value === '') return DEFAULT_DATABASE_REFRESH_INTERVAL
  const num = Number(value)
  return DATABASE_REFRESH_INTERVALS.includes(num) ? num : DEFAULT_DATABASE_REFRESH_INTERVAL
}

export function normalizeDatabaseTransferBatchSize(value = undefined) {
  const num = Number(value)
  return DATABASE_TRANSFER_BATCH_SIZES.includes(num) ? num : DEFAULT_DATABASE_TRANSFER_BATCH_SIZE
}

export function normalizeDatabaseHistoryLimit(value = undefined) {
  const num = Number(value)
  return DATABASE_HISTORY_LIMITS.includes(num) ? num : DEFAULT_DATABASE_HISTORY_LIMIT
}

export function normalizeDatabaseQueryTimeout(value = undefined) {
  if (value === null || value === undefined || value === '') return DEFAULT_DATABASE_QUERY_TIMEOUT
  const num = Number(value)
  return DATABASE_QUERY_TIMEOUTS.includes(num) ? num : DEFAULT_DATABASE_QUERY_TIMEOUT
}

export function normalizeDatabaseQueryLimit(value = undefined) {
  const num = Number(value)
  return DATABASE_QUERY_LIMITS.includes(num) ? num : DEFAULT_DATABASE_QUERY_LIMIT
}

export function normalizeDatabaseExportRows(value = undefined) {
  const num = Number(value)
  return DATABASE_EXPORT_ROWS.includes(num) ? num : DEFAULT_DATABASE_EXPORT_ROWS
}

export function normalizeDatabaseAuditMaxMb(value = undefined) {
  const num = Number(value)
  return DATABASE_AUDIT_MAX_MBS.includes(num) ? num : DEFAULT_DATABASE_AUDIT_MAX_MB
}

export function normalizeDatabaseClientSettings(raw = undefined) {
  const source = raw && typeof raw === 'object' ? raw : {}
  return {
    pageSize: normalizeDatabasePageSize(source.pageSize),
    refreshInterval: normalizeDatabaseRefreshInterval(source.refreshInterval),
    transferBatchSize: normalizeDatabaseTransferBatchSize(source.transferBatchSize),
    historyLimit: normalizeDatabaseHistoryLimit(source.historyLimit)
  }
}
