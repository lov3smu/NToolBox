import { t } from '../i18n'

const TYPE_VALIDATORS = {
  string: (value) => typeof value === 'string',
  integer: (value) => Number.isInteger(value),
  number: (value) => typeof value === 'number' && Number.isFinite(value),
  boolean: (value) => typeof value === 'boolean',
  array: (value) => Array.isArray(value),
  object: (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value),
  null: (value) => value === null
}

const FORMAT_VALIDATORS = {
  email: (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
  uri: (value) => {
    try {
      const parsed = new URL(value)
      return Boolean(parsed.protocol)
    } catch {
      return false
    }
  },
  url: (value) => {
    try {
      const parsed = new URL(value)
      return parsed.protocol === 'http:' || parsed.protocol === 'https:'
    } catch {
      return false
    }
  },
  date: (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)),
  'date-time': (value) => /^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value)),
  uuid: (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value),
  ipv4: (value) => /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/.test(value),
  hostname: (value) =>
    value.length <= 253 &&
    /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(value)
}

function isMissing(value) {
  return value === undefined || value === null || value === ''
}

function cloneValue(value) {
  if (value === null || typeof value !== 'object') return value
  return JSON.parse(JSON.stringify(value))
}

function describeType(value) {
  if (Array.isArray(value)) return 'array'
  if (value === null) return 'null'
  return typeof value
}

function matchesType(type, value) {
  const validator = TYPE_VALIDATORS[type]
  return validator ? validator(value) : true
}

function childPath(base, key) {
  return base ? `${base}.${key}` : key
}

function validateSchemaValue(schema, value, path, errors): any {
  const property: any = schema && typeof schema === 'object' ? schema : {}

  if (Array.isArray(property.allOf)) {
    let current = value
    for (const branch of property.allOf) {
      const before = errors.length
      current = validateSchemaValue(branch, current, path, errors)
      if (errors.length > before) return current
    }
    return current
  }

  if (Array.isArray(property.oneOf) || Array.isArray(property.anyOf)) {
    const branches = Array.isArray(property.oneOf) ? property.oneOf : property.anyOf
    const matches: any[] = []
    for (const branch of branches) {
      const branchErrors: any[] = []
      const candidate = validateSchemaValue(branch, cloneValue(value), path, branchErrors)
      if (branchErrors.length === 0) matches.push(candidate)
    }
    const valid = Array.isArray(property.oneOf) ? matches.length === 1 : matches.length >= 1
    if (!valid) {
      errors.push(
        t('参数 {p0} 不满足允许的结构', {
          p0: path
        })
      )
      return value
    }
    return matches[0]
  }

  if (property.type) {
    const types = Array.isArray(property.type) ? property.type : [property.type]
    if (!types.some((type) => matchesType(type, value))) {
      errors.push(
        t('参数 {p0} 应为 {p1}，实际为 {p2}', {
          p0: path,
          p1: types.join(' | '),
          p2: describeType(value)
        })
      )
      return value
    }
  }

  if (Array.isArray(property.enum) && !property.enum.includes(value)) {
    errors.push(
      t('参数 {p0} 取值无效，可选值：{p1}', {
        p0: path,
        p1: property.enum.join(t('、'))
      })
    )
    return value
  }

  if (Object.prototype.hasOwnProperty.call(property, 'const') && property.const !== value) {
    errors.push(
      t('参数 {p0} 取值无效，可选值：{p1}', {
        p0: path,
        p1: String(property.const)
      })
    )
    return value
  }

  if (typeof value === 'number') {
    if (typeof property.minimum === 'number' && value < property.minimum) {
      errors.push(t('参数 {p0} 不能小于 {p1}', { p0: path, p1: property.minimum }))
      return value
    }
    if (typeof property.maximum === 'number' && value > property.maximum) {
      errors.push(t('参数 {p0} 不能大于 {p1}', { p0: path, p1: property.maximum }))
      return value
    }
    if (typeof property.exclusiveMinimum === 'number' && value <= property.exclusiveMinimum) {
      errors.push(t('参数 {p0} 必须大于 {p1}', { p0: path, p1: property.exclusiveMinimum }))
      return value
    }
    if (typeof property.exclusiveMaximum === 'number' && value >= property.exclusiveMaximum) {
      errors.push(t('参数 {p0} 必须小于 {p1}', { p0: path, p1: property.exclusiveMaximum }))
      return value
    }
    if (typeof property.multipleOf === 'number' && property.multipleOf > 0) {
      const ratio = value / property.multipleOf
      if (Math.abs(ratio - Math.round(ratio)) > 1e-9) {
        errors.push(t('参数 {p0} 必须是 {p1} 的整数倍', { p0: path, p1: property.multipleOf }))
        return value
      }
    }
  }

  if (typeof value === 'string') {
    if (typeof property.minLength === 'number' && value.length < property.minLength) {
      errors.push(t('参数 {p0} 长度不能小于 {p1}', { p0: path, p1: property.minLength }))
      return value
    }
    if (typeof property.maxLength === 'number' && value.length > property.maxLength) {
      errors.push(t('参数 {p0} 长度不能大于 {p1}', { p0: path, p1: property.maxLength }))
      return value
    }
    if (typeof property.pattern === 'string') {
      try {
        if (!new RegExp(property.pattern).test(value)) {
          errors.push(t('参数 {p0} 格式无效', { p0: path }))
          return value
        }
      } catch {
        errors.push(t('参数 {p0} 格式无效', { p0: path }))
        return value
      }
    }
    if (typeof property.format === 'string') {
      const formatValidator = FORMAT_VALIDATORS[property.format]
      if (formatValidator && !formatValidator(value)) {
        errors.push(t('参数 {p0} 格式无效，应为 {p1}', { p0: path, p1: property.format }))
        return value
      }
    }
  }

  if (Array.isArray(value)) {
    if (typeof property.minItems === 'number' && value.length < property.minItems) {
      errors.push(t('参数 {p0} 至少需要 {p1} 项', { p0: path, p1: property.minItems }))
      return value
    }
    if (typeof property.maxItems === 'number' && value.length > property.maxItems) {
      errors.push(t('参数 {p0} 最多允许 {p1} 项', { p0: path, p1: property.maxItems }))
      return value
    }
    const normalizedItems = value.map((item, index) => {
      if (!property.items || typeof property.items !== 'object') return item
      return validateSchemaValue(property.items, item, `${path}[${index}]`, errors)
    })
    if (property.uniqueItems === true) {
      const seen = new Set<any>()
      for (const item of normalizedItems) {
        let key
        try {
          key = JSON.stringify(item)
        } catch {
          key = String(item)
        }
        if (seen.has(key)) {
          errors.push(t('参数 {p0} 不能包含重复项', { p0: path }))
          break
        }
        seen.add(key)
      }
    }
    return normalizedItems
  }

  if (value && typeof value === 'object') {
    const record = value as Record<string, any>
    const properties = property.properties && typeof property.properties === 'object' ? property.properties : null
    const required = new Set<string>(Array.isArray(property.required) ? property.required : [])
    const hasObjectShape = Boolean(properties) || required.size > 0 || property.additionalProperties !== undefined
    if (!hasObjectShape) return value
    const normalized: any = {}
    const known = new Set(Object.keys(properties || {}))
    for (const [key, rawSchema] of Object.entries(properties || {})) {
      const propSchema: any = rawSchema
      let current = record[key]
      if (isMissing(current)) {
        if (propSchema && propSchema.default !== undefined) {
          current = cloneValue(propSchema.default)
        } else if (required.has(key)) {
          errors.push(t('缺少必填参数：{p0}', { p0: childPath(path, key) }))
          continue
        } else {
          continue
        }
      }
      normalized[key] = validateSchemaValue(propSchema, current, childPath(path, key), errors)
    }
    for (const key of required) {
      if (known.has(key)) continue
      if (isMissing(record[key])) {
        errors.push(t('缺少必填参数：{p0}', { p0: childPath(path, key) }))
      } else if (!known.has(key)) {
        normalized[key] = record[key]
      }
    }
    if (property.additionalProperties === true) {
      for (const [key, item] of Object.entries(record)) {
        if (known.has(key)) continue
        normalized[key] = item
      }
    } else if (property.additionalProperties && typeof property.additionalProperties === 'object') {
      for (const [key, item] of Object.entries(record)) {
        if (known.has(key)) continue
        normalized[key] = validateSchemaValue(property.additionalProperties, item, childPath(path, key), errors)
      }
    }
    return normalized
  }

  return value
}

export function normalizeSkillParams(schema, params) {
  if (!schema || typeof schema !== 'object') {
    return { params: params && typeof params === 'object' ? params : {} }
  }

  const input = params === undefined || params === null ? {} : params
  if (typeof input !== 'object' || Array.isArray(input)) {
    return { error: t('工具参数必须是 JSON 对象') }
  }

  const errors: any[] = []
  const normalized = validateSchemaValue(schema, input, '', errors)
  if (errors.length > 0) {
    return { error: errors.join(t('；')) }
  }
  return { params: normalized }
}

const BLOCKED_PATH_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor'])

function getParamValue(params, key) {
  if (!params || typeof params !== 'object') return undefined
  if (Object.prototype.hasOwnProperty.call(params, key)) {
    if (!BLOCKED_PATH_SEGMENTS.has(key)) return params[key]
  }
  const segments = String(key).split('.')
  if (segments.some((segment) => BLOCKED_PATH_SEGMENTS.has(segment))) return undefined
  let current = params
  for (const segment of segments) {
    if (!current || typeof current !== 'object' || !Object.prototype.hasOwnProperty.call(current, segment)) {
      return undefined
    }
    current = current[segment]
  }
  return current
}

export function renderPromptTemplate(template, params: any = {}) {
  const missing = new Set<any>()

  const content = String(template || '').replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (match, key) => {
    const value = getParamValue(params, key)

    if (isMissing(value)) {
      missing.add(key)
      return ''
    }

    if (typeof value === 'object') return JSON.stringify(value)
    return String(value)
  })

  if (missing.size > 0) {
    return { error: t('缺少提示词参数：{p0}', { p0: [...missing].join(t('、')) }) }
  }

  return { content }
}
