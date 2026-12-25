import { t } from '../i18n'

const MAX_TEXT_LENGTH = 200000

export function compact(object) {
  const result: any = {}
  for (const [key, value] of Object.entries(object)) {
    if (value !== undefined) result[key] = value
  }
  return result
}

export function readString(args, key, options: any = {}) {
  const value = args[key]
  if (value === undefined || value === null) {
    return options.required ? { error: t('缺少必填参数：{p0}', { p0: key }) } : {}
  }
  if (typeof value !== 'string') return { error: t('参数 {p0} 必须是字符串', { p0: key }) }
  if (value.length > (options.max || MAX_TEXT_LENGTH)) {
    return {
      error: t('参数 {p0} 超过长度上限（{p1} 字符）', { p0: key, p1: options.max || MAX_TEXT_LENGTH })
    }
  }
  if (options.required && !value.trim()) return { error: t('缺少必填参数：{p0}', { p0: key }) }
  return { value }
}

export function readInteger(args, key, options: any = {}) {
  const value = args[key]
  if (value === undefined || value === null) {
    return options.required ? { error: t('缺少必填参数：{p0}', { p0: key }) } : {}
  }
  const parsed = Number(value)
  if (!Number.isInteger(parsed)) return { error: t('参数 {p0} 必须是整数', { p0: key }) }
  return { value: parsed }
}

export function readBoolean(args, key) {
  const value = args[key]
  return { value: value === true || value === 'true' }
}

export function invalidValue(key, values) {
  return { ok: false, error: t('参数 {p0} 取值无效，可选值：{p1}', { p0: key, p1: values.join('、') }) }
}

export function skillCommand(skill, params) {
  return { ok: true, kind: 'skill', skill, params }
}
