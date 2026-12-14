import { interpolate } from './i18n'
import { isValidSkillName } from './skillOverrides'

export const SKILL_DRAFT_CATEGORIES = Object.freeze(['code', 'database', 'document', 'general', 'security'])
export const SKILL_DRAFT_HANDLER_MAX_CHARS = 60000
export const SKILL_DRAFT_PROMPT_MAX_CHARS = 20000
export const SKILL_DRAFT_MAX_PARAM_DEPTH = 4
export const SKILL_DRAFT_MAX_PROPERTIES = 32

const VERSION_PATTERN = /^\d+\.\d+\.\d+$/
const ICON_PATTERN = /^[a-z0-9][a-z0-9-]{0,31}$/
const PARAM_KEY_PATTERN = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const PARAM_TYPES = new Set(['string', 'number', 'integer', 'boolean', 'array', 'object'])
const ROOT_SCHEMA_KEYS = new Set(['type', 'properties', 'required', 'additionalProperties'])
const PARAM_SCHEMA_KEYS = new Set([
  'type',
  'description',
  'properties',
  'required',
  'items',
  'enum',
  'minimum',
  'maximum',
  'default',
  'additionalProperties'
])
const LOCAL_DEPENDENCY_PATTERNS = [/(?:from|import)\s*\(?\s*['"]\.{1,2}\//, /require\s*\(/, /from\s*['"]file:\/\//]

export type SkillDraftTranslate = (_key: string, _params?: Record<string, unknown>) => string

const defaultTranslate: SkillDraftTranslate = (key, params) => interpolate(key, params)

export interface SkillDraftValidationResult {
  ok: boolean
  errors: string[]
  warnings: string[]
  definition: Record<string, any> | null
  handlerSource: string
  promptContent: string
  kind: 'handler' | 'prompt'
}

function isPlainObject(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function cloneJson(value: any): any {
  return JSON.parse(JSON.stringify(value))
}

function matchesType(type: string, value: any): boolean {
  if (type === 'string') return typeof value === 'string'
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value)
  if (type === 'integer') return Number.isInteger(value)
  if (type === 'boolean') return typeof value === 'boolean'
  if (type === 'array') return Array.isArray(value)
  if (type === 'object') return isPlainObject(value)
  return false
}

function validateParamSchema(
  input: any,
  path: string,
  depth: number,
  errors: string[],
  tr: SkillDraftTranslate
): Record<string, any> | null {
  if (depth > SKILL_DRAFT_MAX_PARAM_DEPTH) {
    errors.push(tr('参数 {path} 嵌套层级过深', { path }))
    return null
  }
  if (!isPlainObject(input)) {
    errors.push(tr('参数 {path} 必须是对象', { path }))
    return null
  }
  for (const key of Object.keys(input)) {
    if (!PARAM_SCHEMA_KEYS.has(key)) {
      errors.push(tr('参数 {path} 包含不支持的字段：{key}', { path, key }))
    }
  }
  const type = String(input.type || '')
  if (!PARAM_TYPES.has(type)) {
    errors.push(tr('参数 {path} 的 type 必须为 string、number、integer、boolean、array 或 object', { path }))
    return null
  }
  const output: Record<string, any> = { type }
  if (input.description !== undefined) {
    if (typeof input.description !== 'string') {
      errors.push(tr('参数 {path} 的 description 必须是字符串', { path }))
    } else {
      output.description = input.description.trim().slice(0, 200)
    }
  }
  if (input.enum !== undefined) {
    if (!Array.isArray(input.enum) || !input.enum.length || input.enum.length > 50) {
      errors.push(tr('参数 {path} 的 enum 必须是 1 到 50 个取值的数组', { path }))
    } else {
      const values = input.enum.filter(
        (item: any) => typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean'
      )
      if (values.length !== input.enum.length || new Set(values).size !== values.length) {
        errors.push(tr('参数 {path} 的 enum 只能包含不重复的字符串、数字或布尔值', { path }))
      } else {
        output.enum = cloneJson(values)
      }
    }
  }
  if (input.minimum !== undefined || input.maximum !== undefined) {
    if (type !== 'number' && type !== 'integer') {
      errors.push(tr('参数 {path} 只有 number 或 integer 可以设置 minimum/maximum', { path }))
    } else {
      const hasMin = input.minimum !== undefined
      const hasMax = input.maximum !== undefined
      if (hasMin && (typeof input.minimum !== 'number' || !Number.isFinite(input.minimum))) {
        errors.push(tr('参数 {path} 的 minimum 必须是有限数字', { path }))
      }
      if (hasMax && (typeof input.maximum !== 'number' || !Number.isFinite(input.maximum))) {
        errors.push(tr('参数 {path} 的 maximum 必须是有限数字', { path }))
      }
      if (
        hasMin &&
        hasMax &&
        typeof input.minimum === 'number' &&
        typeof input.maximum === 'number' &&
        input.minimum > input.maximum
      ) {
        errors.push(tr('参数 {path} 的 minimum 不能大于 maximum', { path }))
      }
      if (hasMin && typeof input.minimum === 'number' && Number.isFinite(input.minimum)) {
        output.minimum = input.minimum
      }
      if (hasMax && typeof input.maximum === 'number' && Number.isFinite(input.maximum)) {
        output.maximum = input.maximum
      }
    }
  }

  if (type === 'array' && input.items !== undefined) {
    if (!isPlainObject(input.items)) {
      errors.push(tr('参数 {path} 的 items 必须是对象', { path }))
    } else {
      const items = validateParamSchema(input.items, `${path}[]`, depth + 1, errors, tr)
      if (items) output.items = items
    }
  } else if (type !== 'array' && input.items !== undefined) {
    errors.push(tr('参数 {path} 只有 array 可以设置 items', { path }))
  }

  if (type === 'object') {
    const propertiesInput = input.properties === undefined ? {} : input.properties
    if (!isPlainObject(propertiesInput)) {
      errors.push(tr('参数 {path} 的 properties 必须是对象', { path }))
    } else {
      const normalizedProperties: Record<string, any> = {}
      const propNames = Object.keys(propertiesInput)
      if (propNames.length > SKILL_DRAFT_MAX_PROPERTIES) {
        errors.push(tr('参数 {path} 的子属性数量不能超过 {max}', { path, max: SKILL_DRAFT_MAX_PROPERTIES }))
      }
      for (const key of propNames) {
        if (!PARAM_KEY_PATTERN.test(key) || UNSAFE_KEYS.has(key)) {
          errors.push(tr('参数名 {path}.{key} 无效', { path, key }))
          continue
        }
        const child = validateParamSchema(propertiesInput[key], `${path}.${key}`, depth + 1, errors, tr)
        if (child) normalizedProperties[key] = child
      }
      output.properties = normalizedProperties
    }
    if (input.required !== undefined) {
      if (!Array.isArray(input.required) || input.required.some((item: any) => typeof item !== 'string')) {
        errors.push(tr('参数 {path} 的 required 必须是字符串数组', { path }))
      } else {
        const seen = new Set<string>()
        const required: string[] = []
        for (const key of input.required) {
          if (seen.has(key)) {
            errors.push(tr('参数 {path} 的 required 包含重复项：{key}', { path, key }))
            continue
          }
          seen.add(key)
          if (!isPlainObject(propertiesInput) || !Object.prototype.hasOwnProperty.call(propertiesInput, key)) {
            errors.push(tr('参数 {path} 的 required 引用了不存在的属性：{key}', { path, key }))
            continue
          }
          const property = propertiesInput[key]
          if (isPlainObject(property) && property.default !== undefined) {
            errors.push(tr('必填参数 {path}.{key} 不能同时设置 default', { path, key }))
          }
          required.push(key)
        }
        output.required = required
      }
    }
    if (input.additionalProperties !== undefined) {
      if (typeof input.additionalProperties !== 'boolean') {
        errors.push(tr('参数 {path} 的 additionalProperties 必须是布尔值', { path }))
      } else {
        output.additionalProperties = input.additionalProperties
      }
    } else {
      output.additionalProperties = false
    }
  } else if (
    input.properties !== undefined ||
    input.required !== undefined ||
    input.additionalProperties !== undefined
  ) {
    errors.push(tr('参数 {path} 只有 object 可以设置 properties、required 或 additionalProperties', { path }))
  }

  if (input.default !== undefined) {
    if (!matchesType(type, input.default)) {
      errors.push(tr('参数 {path} 的 default 与 type 不匹配', { path }))
    } else {
      let valid = true
      if (Array.isArray(output.enum) && !output.enum.includes(input.default)) {
        errors.push(tr('参数 {path} 的 default 必须是 enum 中的取值', { path }))
        valid = false
      }
      if (
        (type === 'number' || type === 'integer') &&
        typeof input.default === 'number' &&
        ((typeof output.minimum === 'number' && input.default < output.minimum) ||
          (typeof output.maximum === 'number' && input.default > output.maximum))
      ) {
        errors.push(tr('参数 {path} 的 default 超出 minimum/maximum 范围', { path }))
        valid = false
      }
      if (valid) {
        try {
          output.default = cloneJson(input.default)
        } catch {
          errors.push(tr('参数 {path} 的 default 必须是可序列化的 JSON 值', { path }))
        }
      }
    }
  }

  return output
}

function validateParametersSchema(input: any, errors: string[], tr: SkillDraftTranslate): Record<string, any> | null {
  if (!isPlainObject(input)) {
    errors.push(tr('parameters 必须是对象类型的 JSON Schema'))
    return null
  }
  for (const key of Object.keys(input)) {
    if (!ROOT_SCHEMA_KEYS.has(key)) {
      errors.push(tr('parameters 包含不支持的字段：{key}', { key }))
    }
  }
  if (input.type !== 'object') {
    errors.push(tr('parameters.type 必须为 object'))
  }
  const propertiesInput = input.properties === undefined ? {} : input.properties
  if (!isPlainObject(propertiesInput)) {
    errors.push(tr('parameters.properties 必须是对象'))
    return null
  }
  const names = Object.keys(propertiesInput)
  if (names.length > SKILL_DRAFT_MAX_PROPERTIES) {
    errors.push(tr('参数数量不能超过 {max}', { max: SKILL_DRAFT_MAX_PROPERTIES }))
  }
  const properties: Record<string, any> = {}
  for (const key of names) {
    if (!PARAM_KEY_PATTERN.test(key) || UNSAFE_KEYS.has(key)) {
      errors.push(tr('参数名 {key} 无效', { key }))
      continue
    }
    const property = validateParamSchema(propertiesInput[key], `parameters.${key}`, 1, errors, tr)
    if (property) properties[key] = property
  }
  const required: string[] = []
  if (input.required !== undefined) {
    if (!Array.isArray(input.required) || input.required.some((item: any) => typeof item !== 'string')) {
      errors.push(tr('parameters.required 必须是字符串数组'))
    } else {
      const seen = new Set<string>()
      for (const key of input.required) {
        if (seen.has(key)) {
          errors.push(tr('parameters.required 包含重复项：{key}', { key }))
          continue
        }
        seen.add(key)
        if (!Object.prototype.hasOwnProperty.call(propertiesInput, key)) {
          errors.push(tr('parameters.required 引用了不存在的属性：{key}', { key }))
          continue
        }
        const property = propertiesInput[key]
        if (isPlainObject(property) && property.default !== undefined) {
          errors.push(tr('必填参数 {key} 不能同时设置 default', { key }))
        }
        required.push(key)
      }
    }
  }
  let additionalProperties = false
  if (input.additionalProperties !== undefined) {
    if (typeof input.additionalProperties !== 'boolean') {
      errors.push(tr('parameters.additionalProperties 必须是布尔值'))
    } else {
      additionalProperties = input.additionalProperties
    }
  }
  return { type: 'object', properties, required, additionalProperties }
}

function validateExamples(input: any, errors: string[], tr: SkillDraftTranslate): Array<Record<string, any>> {
  if (!Array.isArray(input) || !input.length || input.length > 5) {
    errors.push(tr('examples 必须包含 1 到 5 个示例'))
    return []
  }
  const examples: Array<Record<string, any>> = []
  input.forEach((item: any, index: number) => {
    if (!isPlainObject(item)) {
      errors.push(tr('examples[{index}] 必须是对象', { index }))
      return
    }
    if (!isPlainObject(item.input)) {
      errors.push(tr('examples[{index}].input 必须是参数对象', { index }))
      return
    }
    if (typeof item.output !== 'string' || !item.output.trim()) {
      errors.push(tr('examples[{index}].output 必须是非空字符串', { index }))
      return
    }
    if (item.output.trim().length > 2000) {
      errors.push(tr('examples[{index}].output 不能超过 2000 个字符', { index }))
      return
    }
    const serialized = (() => {
      try {
        return JSON.stringify(item.input)
      } catch {
        return ''
      }
    })()
    if (!serialized || serialized.length > 4000) {
      errors.push(tr('examples[{index}].input 无法序列化或内容过长', { index }))
      return
    }
    examples.push({ input: cloneJson(item.input), output: item.output.trim() })
  })
  return examples
}

export function parseSkillDraftJson(content: string): { ok: true; value: any } | { ok: false; error: string } {
  if (typeof content !== 'string' || !content.trim()) return { ok: false, error: 'empty' }
  let text = content.trim()
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fence) text = fence[1].trim()
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch {
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    if (start !== -1 && end > start) {
      try {
        return { ok: true, value: JSON.parse(text.slice(start, end + 1)) }
      } catch {
        // fall through
      }
    }
    return { ok: false, error: 'invalid-json' }
  }
}

export function validateSkillDraft(raw: any, tr: SkillDraftTranslate = defaultTranslate): SkillDraftValidationResult {
  const errors: string[] = []
  const warnings: string[] = []
  const empty = {
    ok: false,
    errors,
    warnings,
    definition: null,
    handlerSource: '',
    promptContent: '',
    kind: 'handler' as const
  }
  if (!isPlainObject(raw)) {
    errors.push(tr('技能草稿必须是 JSON 对象'))
    return empty
  }

  const name = typeof raw.name === 'string' ? raw.name.trim() : ''
  if (!isValidSkillName(name)) {
    errors.push(tr('name 必须为小写字母、数字和连字符，且不超过 64 个字符'))
  }

  let version = '1.0.0'
  if (raw.version !== undefined && raw.version !== null && raw.version !== '') {
    version = String(raw.version).trim()
    if (!VERSION_PATTERN.test(version)) {
      errors.push(tr('version 必须为语义化版本号，例如 1.0.0'))
    }
  }

  const description = typeof raw.description === 'string' ? raw.description.trim() : ''
  if (description.length < 5) {
    errors.push(tr('description 至少需要 5 个字符'))
  } else if (description.length > 500) {
    errors.push(tr('description 不能超过 500 个字符'))
  }

  let author = 'AI 生成'
  if (raw.author !== undefined && raw.author !== null && String(raw.author).trim()) {
    author = String(raw.author).trim()
    if (author.length > 80) {
      errors.push(tr('author 不能超过 80 个字符'))
    }
  }

  let category = 'general'
  if (raw.category !== undefined && raw.category !== null && String(raw.category).trim()) {
    category = String(raw.category).trim()
    if (!SKILL_DRAFT_CATEGORIES.includes(category)) {
      errors.push(tr('category 必须为 {values} 之一', { values: SKILL_DRAFT_CATEGORIES.join('、') }))
    }
  }

  let icon = 'default'
  if (raw.icon !== undefined && raw.icon !== null && String(raw.icon).trim()) {
    icon = String(raw.icon).trim()
    if (!ICON_PATTERN.test(icon)) {
      errors.push(tr('icon 必须为小写字母、数字和连字符，且不超过 32 个字符'))
    }
  }

  const tags: string[] = []
  if (raw.tags !== undefined && raw.tags !== null) {
    if (!Array.isArray(raw.tags)) {
      errors.push(tr('tags 必须是字符串数组'))
    } else {
      for (const item of raw.tags) {
        if (typeof item !== 'string') continue
        const tag = item.trim().slice(0, 24)
        if (tag && !tags.includes(tag)) tags.push(tag)
        if (tags.length >= 8) break
      }
    }
  }

  const parameters = validateParametersSchema(
    raw.parameters === undefined ? { type: 'object', properties: {} } : raw.parameters,
    errors,
    tr
  )
  const examples = validateExamples(raw.examples, errors, tr)

  const handlerSource = typeof raw.handler === 'string' ? raw.handler.trim() : ''
  let promptContent = typeof raw.prompt === 'string' ? raw.prompt.trim() : ''
  if (typeof raw.prompt !== 'string' && typeof raw.promptTemplate === 'string' && !raw.handler) {
    promptContent = raw.promptTemplate.trim()
  }
  if (handlerSource) {
    if (promptContent) warnings.push(tr('同时提供了 handler 与 prompt，已优先使用 handler'))
    promptContent = ''
    if (handlerSource.length > SKILL_DRAFT_HANDLER_MAX_CHARS) {
      errors.push(tr('handler 脚本不能超过 {max} 个字符', { max: SKILL_DRAFT_HANDLER_MAX_CHARS }))
    }
    if (LOCAL_DEPENDENCY_PATTERNS.some((pattern) => pattern.test(handlerSource))) {
      errors.push(tr('handler 脚本必须自包含，不能使用 require 或相对路径导入'))
    }
    if (!/export\s+default\b/.test(handlerSource)) {
      errors.push(tr('handler 脚本必须通过 export default 导出处理函数'))
    }
  } else if (promptContent) {
    if (promptContent.length > SKILL_DRAFT_PROMPT_MAX_CHARS) {
      errors.push(tr('prompt 模板不能超过 {max} 个字符', { max: SKILL_DRAFT_PROMPT_MAX_CHARS }))
    }
  } else {
    errors.push(tr('必须提供 handler 脚本或 prompt 模板之一'))
  }

  if (errors.length) {
    return {
      ...empty,
      handlerSource: handlerSource === promptContent ? '' : handlerSource,
      promptContent: handlerSource ? '' : promptContent,
      kind: handlerSource ? 'handler' : 'prompt'
    }
  }

  const definition: Record<string, any> = {
    name,
    version,
    description,
    author,
    category,
    tags,
    icon,
    parameters,
    examples
  }
  if (handlerSource) definition.handler = 'handler.js'
  else definition.promptTemplate = 'prompt.txt'

  return {
    ok: true,
    errors,
    warnings,
    definition,
    handlerSource,
    promptContent,
    kind: handlerSource ? 'handler' : 'prompt'
  }
}
