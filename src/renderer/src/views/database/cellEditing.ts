import { t } from '@/i18n'

const NUMERIC_TYPES = new Set([
  'tinyint',
  'smallint',
  'mediumint',
  'int',
  'integer',
  'bigint',
  'decimal',
  'numeric',
  'float',
  'double',
  'real',
  'year'
])

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const DATE_COMPACT_PATTERN = /^\d{4}\/\d{1,2}\/\d{1,2}$/
const DATETIME_PATTERN = /^\d{4}-\d{2}-\d{2}[ T]\d{1,2}:\d{2}(:\d{2}(\.\d{1,6})?)?$/
const TIME_PATTERN = /^-?\d{1,3}:\d{2}(:\d{2}(\.\d{1,6})?)?$/

export function cellEditorKind(columnType) {
  const type = String(columnType || '')
    .toLowerCase()
    .trim()
  const base = type.split(/[\s(]/)[0]
  if (base === 'bool' || base === 'boolean' || type === 'bit(1)' || type.startsWith('tinyint(1)')) return 'bool'
  if (base === 'date') return 'date'
  if (base === 'datetime' || base === 'timestamp' || base === 'datetimeoffset' || base === 'smalldatetime') {
    return 'datetime'
  }
  if (base === 'timedelta') return 'timedelta'
  if (base === 'time') return 'time'
  if (base === 'json' || base === 'jsonb') return 'json'
  if (NUMERIC_TYPES.has(base)) return 'number'
  return 'text'
}

export function validateCellInput(kind, text) {
  const value = String(text ?? '').trim()
  if (!value) return ''
  if (kind === 'number') {
    if (!Number.isFinite(Number(value))) return t('请输入有效的数字')
    return ''
  }
  if (kind === 'date') {
    if (!DATE_PATTERN.test(value) && !DATE_COMPACT_PATTERN.test(value)) return t('请输入有效的日期（YYYY-MM-DD）')
    return ''
  }
  if (kind === 'datetime') {
    if (!DATETIME_PATTERN.test(value)) return t('请输入有效的日期时间（YYYY-MM-DD HH:mm:ss）')
    return ''
  }
  if (kind === 'time' || kind === 'timedelta') {
    if (!TIME_PATTERN.test(value)) return t('请输入有效的时间（HH:mm:ss）')
    return ''
  }
  if (kind === 'json') {
    try {
      JSON.parse(value)
    } catch {
      return t('JSON 格式无效')
    }
  }
  return ''
}
