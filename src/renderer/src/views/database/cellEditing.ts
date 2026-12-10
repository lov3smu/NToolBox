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

// 选中列后直接键入字符进入编辑：把首个字符写入刚挂载的编辑框并触发 input 同步。
// 优先用 insertText 产生真实用户编辑（标记 dirty，失焦/回车会触发 change 提交）；失败时退回原生 setter。
export function prefillCellEditor(cellEl, text) {
  const inputEl = cellEl?.querySelector('input.cell-editor')
  if (!inputEl || !text) return
  inputEl.focus()
  let inserted = false
  try {
    inputEl.select()
    inserted = document.execCommand('insertText', false, text)
  } catch {
    // execCommand 不可用时走原生 setter 兜底
  }
  if (inserted) return
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  if (setter) setter.call(inputEl, text)
  else inputEl.value = text
  inputEl.dispatchEvent(new Event('input', { bubbles: true }))
}
