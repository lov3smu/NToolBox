import { TOOL_METADATA } from '../../../../shared/toolMetadata'

const DEFAULT_XML_TOOL_REFS = Object.freeze(Object.keys(TOOL_METADATA))
const BLOCKED_ARG_KEYS = new Set(['__proto__', 'prototype', 'constructor'])
const XML_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_.:-]*$/
const XML_MAX_DEPTH = 20
const XML_DIALECT_WRAPPER_NAMES = ['tool_call', 'tool_calls', 'function_calls', 'minimax:tool_call']
const XML_DIALECT_CALL_NAMES = ['function', 'invoke', 'tool_use']
const XML_DIALECT_PARAMETER_NAMES = new Set(['parameter', 'param', 'argument', 'arg'])
const XML_DIALECT_RESERVED_ATTRS = new Set(['name', 'id', 'type', 'function', 'tool', 'tool_name', 'index'])
const XML_DIALECT_GATE_NAMES = [...XML_DIALECT_WRAPPER_NAMES, ...XML_DIALECT_CALL_NAMES]

function parseArguments(value) {
  if (value === undefined || value === null) return '{}'
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return '{}'
    try {
      JSON.parse(trimmed)
      return trimmed
    } catch {
      return JSON.stringify({ input: value })
    }
  }
  try {
    return JSON.stringify(value)
  } catch {
    return '{}'
  }
}

function toToolCall(entry, fallbackIndex = 0) {
  if (!entry || typeof entry !== 'object') return null
  const fn = entry.function && typeof entry.function === 'object' ? entry.function : null
  const name = String((fn ? fn.name : entry.name || entry.tool || entry.tool_name) || '').trim()
  if (!name) return null
  const rawArgs = fn ? fn.arguments : (entry.arguments ?? entry.parameters ?? entry.args ?? entry.input ?? entry.params)
  const id = String(entry.id || `call_local_${fallbackIndex + 1}`).trim()
  return {
    id,
    type: 'function',
    function: {
      name,
      arguments: parseArguments(rawArgs)
    }
  }
}

function collectPayloadCalls(payload, output, depth = 0) {
  if (!payload || depth > 4) return
  if (Array.isArray(payload)) {
    for (const item of payload) collectPayloadCalls(item, output, depth + 1)
    return
  }
  if (typeof payload !== 'object') return
  if (Array.isArray(payload.tool_calls)) {
    for (const item of payload.tool_calls) collectPayloadCalls(item, output, depth + 1)
    return
  }
  if (Array.isArray(payload.calls)) {
    for (const item of payload.calls) collectPayloadCalls(item, output, depth + 1)
    return
  }
  const call = toToolCall(payload, output.length)
  if (call) output.push(call)
}

export function normalizeLocalToolCalls(rawToolCalls) {
  const output: any[] = []
  collectPayloadCalls(rawToolCalls, output)
  const seenIds = new Set<any>()
  return output.map((call, index) => {
    let id = call.id
    if (!id || seenIds.has(id)) id = `call_local_${index + 1}`
    seenIds.add(id)
    return { ...call, id }
  })
}

function tryParseToolPayload(raw) {
  const text = String(raw || '').trim()
  if (!text) return null
  try {
    const parsed = JSON.parse(text)
    const calls: any[] = []
    collectPayloadCalls(parsed, calls)
    return calls.length ? calls : null
  } catch {
    return null
  }
}

const TOOL_CALL_BLOCK = /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/gi
const FENCED_BLOCK = /```(?:json|tool_call|tool-call)?\s*\n([\s\S]*?)```/gi

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function normalizeToolContext(toolRefs) {
  const provided = toolRefs === undefined ? DEFAULT_XML_TOOL_REFS : Array.isArray(toolRefs) ? toolRefs : []
  const source =
    toolRefs === undefined ? provided : provided.length > 0 ? [...provided, ...DEFAULT_XML_TOOL_REFS] : provided
  const byLower = new Map()
  for (const entry of source) {
    const name =
      typeof entry === 'string' ? entry : entry && typeof entry === 'object' ? entry.function?.name || entry.name : ''
    if (typeof name !== 'string') continue
    const canonical = name.trim()
    if (!canonical) continue
    const lower = canonical.toLowerCase()
    if (byLower.has(lower)) continue
    const schema =
      entry && typeof entry === 'object' && !Array.isArray(entry)
        ? entry.function?.parameters || entry.parameters
        : undefined
    byLower.set(lower, { name: canonical, schema })
  }
  const xmlNames = []
  for (const entry of byLower.values()) {
    if (XML_NAME_PATTERN.test(entry.name)) xmlNames.push(entry.name)
  }
  return { byLower, xmlNames }
}

function decodeXmlEntities(value) {
  return String(value || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body) => {
    const lower = String(body).toLowerCase()
    if (lower === 'lt') return '<'
    if (lower === 'gt') return '>'
    if (lower === 'amp') return '&'
    if (lower === 'quot') return '"'
    if (lower === 'apos') return "'"
    let code = Number.NaN
    if (lower.startsWith('#x')) code = Number.parseInt(lower.slice(2), 16)
    else if (lower.startsWith('#')) code = Number.parseInt(lower.slice(1), 10)
    if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return match
    try {
      return String.fromCodePoint(code)
    } catch {
      return match
    }
  })
}

function mapDsmlTagName(name) {
  const lower = String(name || '').toLowerCase()
  if (lower === 'calls') return 'tool_calls'
  if (lower === 'call') return 'tool_call'
  if (lower === 'function_call') return 'tool_call'
  return name
}

function dsmlTagPattern() {
  return /<(\/?)[\uFF5C|]DSML[\uFF5C|]\s*([A-Za-z_][A-Za-z0-9_.:-]*)((?:\s+[^<>]*?)?)(\/?)>/gi
}

function normalizeDsmlToolMarkup(text) {
  if (typeof text !== 'string' || !/DSML/i.test(text)) return text
  return text.replace(dsmlTagPattern(), (match, slash, name, attrs, selfClosing) => {
    return `<${slash}${mapDsmlTagName(name)}${attrs || ''}${selfClosing || ''}>`
  })
}

function parseXmlAttributes(raw) {
  const attrs: Record<string, string> = {}
  if (!raw) return attrs
  const pattern = /([A-Za-z_][A-Za-z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
  let match
  while ((match = pattern.exec(raw))) {
    if (BLOCKED_ARG_KEYS.has(match[1])) continue
    attrs[match[1]] = match[2] ?? match[3] ?? ''
  }
  return attrs
}

function matchXmlOpeningTag(text, start) {
  if (text[start] !== '<') return null
  const match = /^<([A-Za-z_][A-Za-z0-9_.:-]*)((?:\s+[^<>]*?)?)(\/?)>/.exec(text.slice(start))
  if (!match) return null
  return {
    name: match[1],
    attributes: parseXmlAttributes(match[2] || ''),
    selfClosing: match[3] === '/',
    end: start + match[0].length
  }
}

function parseXmlElement(text, start, depth = 0) {
  if (depth > XML_MAX_DEPTH) return null
  const open = matchXmlOpeningTag(text, start)
  if (!open) return null
  if (open.selfClosing) {
    return { name: open.name, attributes: open.attributes, children: [], text: '', end: open.end }
  }
  const children = []
  const textParts = []
  let cursor = open.end
  while (cursor < text.length) {
    const nextTag = text.indexOf('<', cursor)
    if (nextTag < 0) return null
    textParts.push(text.slice(cursor, nextTag))
    if (text.startsWith('<!--', nextTag)) {
      const end = text.indexOf('-->', nextTag + 4)
      if (end < 0) return null
      cursor = end + 3
      continue
    }
    if (text.startsWith('<![CDATA[', nextTag)) {
      const end = text.indexOf(']]>', nextTag + 9)
      if (end < 0) return null
      textParts.push(text.slice(nextTag + 9, end))
      cursor = end + 3
      continue
    }
    if (text.startsWith('</', nextTag)) {
      const close = /^<\/\s*([A-Za-z_][A-Za-z0-9_.:-]*)\s*>/.exec(text.slice(nextTag))
      if (!close || close[1].toLowerCase() !== open.name.toLowerCase()) return null
      return {
        name: open.name,
        attributes: open.attributes,
        children,
        text: textParts.join(''),
        end: nextTag + close[0].length
      }
    }
    if (text[nextTag + 1] === '!' || text[nextTag + 1] === '?') {
      const end = text.indexOf('>', nextTag + 1)
      if (end < 0) return null
      cursor = end + 1
      continue
    }
    if (text[nextTag + 1] === '/') return null
    const child = parseXmlElement(text, nextTag, depth + 1)
    if (!child) {
      textParts.push('<')
      cursor = nextTag + 1
      continue
    }
    children.push(child)
    cursor = child.end
  }
  return null
}

function propertySchema(schema, name) {
  if (!schema || typeof schema !== 'object') return undefined
  if (schema.type !== 'object') return undefined
  const properties = schema.properties
  if (!properties || typeof properties !== 'object') return undefined
  return Object.prototype.hasOwnProperty.call(properties, name) ? properties[name] : undefined
}

function coerceXmlLeaf(raw, schema) {
  const text = decodeXmlEntities(String(raw ?? '')).trim()
  if (!schema || typeof schema !== 'object') return text
  if (schema.type === 'boolean') {
    const lower = text.toLowerCase()
    if (lower === 'true') return true
    if (lower === 'false') return false
    return text
  }
  if (schema.type === 'integer') {
    if (/^[+-]?\d+$/.test(text)) {
      const value = Number(text)
      if (Number.isSafeInteger(value)) return value
    }
    return text
  }
  if (schema.type === 'number') {
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) {
      const value = Number(text)
      if (Number.isFinite(value)) return value
    }
    return text
  }
  if (schema.type === 'array' || schema.type === 'object') {
    try {
      const parsed = JSON.parse(text)
      if (schema.type === 'array' && Array.isArray(parsed)) return parsed
      if (schema.type === 'object' && parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
    } catch {
      // 非 JSON 文本继续按字符串交给 schema 校验
    }
  }
  return text
}

function parseXmlValue(element, schema, depth = 0) {
  if (depth > XML_MAX_DEPTH) return undefined
  if (element.children.length > 0) {
    if (schema?.type === 'array') {
      const values = []
      for (const child of element.children) {
        const value = parseXmlValue(child, schema.items, depth + 1)
        if (value !== undefined) values.push(value)
      }
      return values
    }
    return xmlElementToArgs(element, schema, depth + 1) ?? {}
  }
  if (schema?.type === 'array') {
    try {
      const parsed = JSON.parse(decodeXmlEntities(element.text || '').trim())
      if (Array.isArray(parsed)) return parsed
    } catch {
      // 单个重复参数元素按 items 类型转换
    }
    return coerceXmlLeaf(element.text, schema.items)
  }
  return coerceXmlLeaf(element.text, schema)
}

function xmlElementToArgs(element, schema, depth = 0) {
  if (depth > XML_MAX_DEPTH) return null
  const args = {}
  let hasArg = false
  for (const [key, rawValue] of Object.entries(element.attributes || {})) {
    if (BLOCKED_ARG_KEYS.has(key)) continue
    args[key] = coerceXmlLeaf(rawValue, propertySchema(schema, key))
    hasArg = true
  }
  const grouped = new Map()
  for (const child of element.children) {
    if (BLOCKED_ARG_KEYS.has(child.name)) continue
    const value = parseXmlValue(child, propertySchema(schema, child.name), depth + 1)
    if (value === undefined) continue
    const list = grouped.get(child.name)
    if (list) list.push(value)
    else grouped.set(child.name, [value])
  }
  for (const [key, values] of grouped) {
    args[key] = values.length > 1 ? values : values[0]
    hasArg = true
  }
  if (!hasArg && element.children.length === 0) {
    const inline = decodeXmlEntities(element.text || '').trim()
    if (inline.startsWith('{')) {
      try {
        const parsed = JSON.parse(inline)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          for (const [key, value] of Object.entries(parsed)) {
            if (BLOCKED_ARG_KEYS.has(key)) continue
            args[key] = value
            hasArg = true
          }
        }
      } catch {
        // 根节点文本不是 JSON 参数对象
      }
    }
  }
  return hasArg ? args : null
}

function addGroupedArgument(grouped, key, value) {
  if (!key || BLOCKED_ARG_KEYS.has(key) || value === undefined) return
  const existing = grouped.get(key)
  if (existing) existing.push(value)
  else grouped.set(key, [value])
}

function groupedToArguments(grouped) {
  const args = {}
  for (const [key, values] of grouped) args[key] = values.length > 1 ? values : values[0]
  return args
}

function canonicalCallSpec(context, rawName) {
  const raw = String(rawName || '').trim()
  if (!raw) return null
  const known = context.byLower.get(raw.toLowerCase())
  return { name: known?.name || raw, schema: known?.schema }
}

function parseJsonArgumentsObject(raw) {
  const text = String(raw || '').trim()
  if (!text.startsWith('{')) return null
  try {
    const parsed = JSON.parse(text)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
  } catch {
    // 非 JSON 参数对象
  }
  return null
}

function callNameFromElement(element) {
  const attrs = element?.attributes || {}
  return String(attrs.name || attrs.function || attrs.tool || attrs.tool_name || '').trim()
}

function callIdFromElement(element) {
  const attrs = element?.attributes || {}
  return String(attrs.id || attrs.call_id || '').trim()
}

function parameterKeyFromElement(element) {
  const attrs = element?.attributes || {}
  return String(attrs.name || attrs.key || attrs.argument || attrs.arg || '').trim()
}

function parameterTypeHint(element) {
  const attrs = element?.attributes || {}
  for (const type of ['string', 'integer', 'number', 'boolean', 'array', 'object']) {
    if (attrs[type] === 'true') return { type }
  }
  const declared = typeof attrs.type === 'string' ? attrs.type.toLowerCase() : ''
  if (['string', 'integer', 'number', 'boolean', 'array', 'object'].includes(declared)) return { type: declared }
  return undefined
}

function parseParameterValue(element, schema) {
  const attrs = element.attributes || {}
  const effectiveSchema = schema || parameterTypeHint(element)
  if (!element.children.length && !String(element.text || '').trim() && attrs.value !== undefined) {
    return coerceXmlLeaf(attrs.value, effectiveSchema)
  }
  return parseXmlValue(element, effectiveSchema)
}

function parseCallArguments(element, schema) {
  const grouped = new Map()
  for (const child of element.children) {
    const lower = child.name.toLowerCase()
    const isParameter = XML_DIALECT_PARAMETER_NAMES.has(lower)
    const key = isParameter ? parameterKeyFromElement(child) : child.name
    if (!key || BLOCKED_ARG_KEYS.has(key)) continue
    const value = parseParameterValue(child, propertySchema(schema, key))
    addGroupedArgument(grouped, key, value)
  }
  for (const [key, rawValue] of Object.entries(element.attributes || {})) {
    if (XML_DIALECT_RESERVED_ATTRS.has(key) || BLOCKED_ARG_KEYS.has(key)) continue
    addGroupedArgument(grouped, key, coerceXmlLeaf(rawValue, propertySchema(schema, key)))
  }
  if (grouped.size === 0 && element.children.length === 0) {
    const inline = parseJsonArgumentsObject(decodeXmlEntities(element.text || ''))
    if (inline) {
      for (const [key, value] of Object.entries(inline)) {
        if (BLOCKED_ARG_KEYS.has(key)) continue
        addGroupedArgument(grouped, key, value)
      }
    }
  }
  return groupedToArguments(grouped)
}

function callFromElement(element, context) {
  const rawName = callNameFromElement(element)
  if (!rawName) return null
  const spec = canonicalCallSpec(context, rawName)
  if (!spec) return null
  const call: any = { name: spec.name, arguments: parseCallArguments(element, spec.schema) }
  const id = callIdFromElement(element)
  if (id) call.id = id
  return call
}

function extractStandardCallElements(text, context) {
  const calls: any[] = []
  let cursor = 0
  let output = ''
  const pattern = /<(function|invoke|tool_use)(?=[\s/>])/gi
  let match
  while ((match = pattern.exec(text))) {
    const start = match.index
    if (start < cursor) {
      pattern.lastIndex = Math.max(pattern.lastIndex, cursor)
      continue
    }
    const element = parseXmlElement(text, start)
    if (!element) {
      pattern.lastIndex = Math.max(pattern.lastIndex, start + match[0].length)
      continue
    }
    const call = callFromElement(element, context)
    if (!call) {
      pattern.lastIndex = Math.max(pattern.lastIndex, element.end)
      continue
    }
    output += text.slice(cursor, start)
    cursor = element.end
    calls.push(call)
    pattern.lastIndex = element.end
  }
  if (!calls.length) return { calls: [], content: text, embeddedCount: 0 }
  output += text.slice(cursor)
  return { calls, content: output.trim(), embeddedCount: calls.length }
}

function parseSpecialParameters(body, schema) {
  const grouped = new Map()
  const specialPattern = /<parameter\s*=\s*([A-Za-z_][A-Za-z0-9_.:-]*)\s*>([\s\S]*?)<\/parameter\s*>/gi
  let match
  while ((match = specialPattern.exec(body))) {
    addGroupedArgument(grouped, match[1], coerceXmlLeaf(match[2], propertySchema(schema, match[1])))
  }
  const standardPattern = /<parameter\b(?=[\s/>])/gi
  while ((match = standardPattern.exec(body))) {
    const element = parseXmlElement(body, match.index)
    if (!element) {
      standardPattern.lastIndex = Math.max(standardPattern.lastIndex, match.index + match[0].length)
      continue
    }
    const key = parameterKeyFromElement(element)
    if (key && !BLOCKED_ARG_KEYS.has(key)) {
      addGroupedArgument(grouped, key, parseParameterValue(element, propertySchema(schema, key)))
    }
    standardPattern.lastIndex = element.end
  }
  if (grouped.size === 0) {
    const inline = parseJsonArgumentsObject(body)
    if (inline) {
      for (const [key, value] of Object.entries(inline)) addGroupedArgument(grouped, key, value)
    }
  }
  return groupedToArguments(grouped)
}

function collectSpecialFunctionCalls(text, context) {
  const calls: any[] = []
  const pattern = /<function\s*=\s*([A-Za-z_][A-Za-z0-9_.:-]*)\s*>([\s\S]*?)<\/function\s*>/gi
  let match
  while ((match = pattern.exec(text))) {
    const spec = canonicalCallSpec(context, match[1])
    if (!spec) continue
    calls.push({ name: spec.name, arguments: parseSpecialParameters(match[2], spec.schema) })
  }
  return calls
}

function extractSpecialFunctionElements(text, context) {
  const calls: any[] = []
  let cursor = 0
  let output = ''
  const pattern = /<function\s*=\s*([A-Za-z_][A-Za-z0-9_.:-]*)\s*>([\s\S]*?)<\/function\s*>/gi
  let match
  while ((match = pattern.exec(text))) {
    const start = match.index
    if (start < cursor) continue
    const spec = canonicalCallSpec(context, match[1])
    if (!spec) continue
    output += text.slice(cursor, start)
    cursor = pattern.lastIndex
    calls.push({ name: spec.name, arguments: parseSpecialParameters(match[2], spec.schema) })
  }
  if (!calls.length) return { calls: [], content: text, embeddedCount: 0 }
  output += text.slice(cursor)
  return { calls, content: output.trim(), embeddedCount: calls.length }
}

function callsFromWrapperBody(wrapperName, body, context) {
  const jsonCalls = tryParseToolPayload(body)
  if (jsonCalls) return jsonCalls
  if (wrapperName === 'tool_calls') {
    const nested = extractWrappedToolCalls(body, context)
    if (nested.embeddedCount > 0) return nested.calls
  }
  const calls: any[] = []
  calls.push(...collectSpecialFunctionCalls(body, context))
  calls.push(...extractStandardCallElements(body, context).calls)
  return calls
}

function extractWrappedToolCalls(text, context) {
  const calls: any[] = []
  let cursor = 0
  let output = ''
  const pattern = /<(tool_call|tool_calls|function_calls|minimax:tool_call)(?=[\s/>])/gi
  let match
  while ((match = pattern.exec(text))) {
    const start = match.index
    if (start < cursor) {
      pattern.lastIndex = Math.max(pattern.lastIndex, cursor)
      continue
    }
    const open = matchXmlOpeningTag(text, start)
    if (!open) continue
    if (open.selfClosing) {
      pattern.lastIndex = Math.max(pattern.lastIndex, open.end)
      continue
    }
    const end = findXmlClosingTagEnd(text, open)
    if (end < 0) continue
    const closeStart = text.lastIndexOf('<', end - 1)
    const body = text.slice(open.end, closeStart)
    let blockCalls = callsFromWrapperBody(open.name.toLowerCase(), body, context)
    if (!blockCalls.length && open.attributes?.name) {
      const spec = canonicalCallSpec(context, open.attributes.name)
      if (spec) {
        blockCalls = [
          {
            name: spec.name,
            arguments: parseJsonArgumentsObject(body) || parseSpecialParameters(body, spec.schema)
          }
        ]
      }
    }
    if (!blockCalls.length) continue
    output += text.slice(cursor, start)
    cursor = end
    calls.push(...blockCalls)
    pattern.lastIndex = end
  }
  if (!calls.length) return { calls: [], content: text, embeddedCount: 0 }
  output += text.slice(cursor)
  return { calls, content: output.trim(), embeddedCount: calls.length }
}

function extractDialectXmlCalls(text, context) {
  const wrapped = extractWrappedToolCalls(text, context)
  const calls = [...wrapped.calls]
  let content = wrapped.content
  const special = extractSpecialFunctionElements(content, context)
  if (special.embeddedCount > 0) {
    calls.push(...special.calls)
    content = special.content
  }
  const standard = extractStandardCallElements(content, context)
  if (standard.embeddedCount > 0) {
    calls.push(...standard.calls)
    content = standard.content
  }
  if (!calls.length) return { calls: [], content: text, embeddedCount: 0 }
  return { calls, content: content.trim(), embeddedCount: calls.length }
}

function extractXmlInvocations(text, context) {
  if (!context.xmlNames.length) return { calls: [], content: text, embeddedCount: 0 }
  const alternation = context.xmlNames
    .slice()
    .sort((a, b) => b.length - a.length)
    .map((name) => escapeRegExp(name))
    .join('|')
  const pattern = new RegExp(`<(${alternation})(?=[\\s/>])`, 'gi')
  const calls = []
  let cursor = 0
  let output = ''
  let match
  while ((match = pattern.exec(text))) {
    const start = match.index
    if (start < cursor) continue
    const spec = context.byLower.get(match[1].toLowerCase())
    if (!spec) continue
    const element = parseXmlElement(text, start)
    if (!element || element.name.toLowerCase() !== match[1].toLowerCase()) continue
    const args = xmlElementToArgs(element, spec.schema)
    if (!args) continue
    output += text.slice(cursor, start)
    cursor = element.end
    calls.push({ name: spec.name, arguments: args })
    pattern.lastIndex = element.end
  }
  if (!calls.length) return { calls: [], content: text, embeddedCount: 0 }
  output += text.slice(cursor)
  return { calls, content: output.trim(), embeddedCount: calls.length }
}

export function extractXmlToolCallsFromContent(content, toolRefs = undefined) {
  const text = typeof content === 'string' ? content : ''
  if (!text) return { toolCalls: [], content: text, embeddedCount: 0 }
  const source = normalizeDsmlToolMarkup(text)
  const context = normalizeToolContext(toolRefs)
  const dialect = extractDialectXmlCalls(source, context)
  const calls = [...dialect.calls]
  let cleaned = dialect.content
  const root = extractXmlInvocations(dialect.embeddedCount > 0 ? cleaned : source, context)
  if (root.embeddedCount > 0) {
    calls.push(...root.calls)
    cleaned = root.content
  }
  if (!calls.length) return { toolCalls: [], content: text, embeddedCount: 0 }
  return {
    toolCalls: normalizeLocalToolCalls(calls),
    content: cleaned.trim(),
    embeddedCount: calls.length
  }
}

export function applyXmlToolCallsToResult(result, toolRefs = undefined) {
  if (!result || result.success === false || typeof result.content !== 'string') return result
  const extracted = extractXmlToolCallsFromContent(result.content, toolRefs)
  if (!extracted.embeddedCount) return result
  const existing = Array.isArray(result.tool_calls) ? result.tool_calls : []
  return {
    ...result,
    content: extracted.content,
    tool_calls: normalizeLocalToolCalls([...existing, ...extracted.toolCalls])
  }
}

export function applyEmbeddedToolCallsToResult(result, toolRefs = undefined) {
  if (!result || result.success === false || typeof result.content !== 'string') return result
  if (Array.isArray(toolRefs) && toolRefs.length === 0) return result
  const existing = Array.isArray(result.tool_calls) ? result.tool_calls : []
  const extracted = extractLocalToolCallsFromContent(result.content, existing, toolRefs)
  if (!extracted.embeddedCount) return result
  return {
    ...result,
    content: extracted.content,
    tool_calls: extracted.toolCalls
  }
}

function findXmlClosingTagEnd(text, open) {
  const pattern = new RegExp(`<\\/?${escapeRegExp(open.name)}(?=[\\s/>])[^<>]*>`, 'gi')
  pattern.lastIndex = open.end
  let depth = 1
  let match
  while ((match = pattern.exec(text))) {
    const tag = match[0]
    if (tag.startsWith('</')) {
      depth -= 1
      if (depth === 0) return match.index + tag.length
    } else if (!tag.endsWith('/>')) {
      depth += 1
    }
  }
  return -1
}

function matchDsmlOpeningTag(text) {
  if (!text.startsWith('<')) return null
  const match = /^<[\uFF5C|]DSML[\uFF5C|]\s*([A-Za-z_][A-Za-z0-9_.:-]*)((?:\s+[^<>]*?)?)(\/?)>/i.exec(text)
  if (!match) return null
  return {
    name: mapDsmlTagName(match[1]),
    selfClosing: match[3] === '/',
    end: match[0].length
  }
}

function couldBePartialDsmlTag(text) {
  if (!text.startsWith('<')) return false
  const lower = text.toLowerCase()
  for (const left of ['|', '｜']) {
    for (const right of ['|', '｜']) {
      const prefix = `<${left}dsml${right}`
      if (prefix.startsWith(lower) || lower.startsWith(prefix)) return true
    }
  }
  return false
}

function findDsmlClosingTagEnd(text, open) {
  if (open.selfClosing) return open.end
  const pattern = dsmlTagPattern()
  pattern.lastIndex = open.end
  let depth = 1
  let match
  while ((match = pattern.exec(text))) {
    const name = mapDsmlTagName(match[2]).toLowerCase()
    if (name !== open.name.toLowerCase()) continue
    if (match[1] === '/') {
      depth -= 1
      if (depth === 0) return match.index + match[0].length
    } else if (!match[4]) {
      depth += 1
    }
  }
  return -1
}

export function createToolCallContentGate(toolRefs = undefined, onContent: (_text: string) => void = () => {}) {
  const context = normalizeToolContext(toolRefs)
  if (Array.isArray(toolRefs) && toolRefs.length === 0) return { push: () => {}, flush: () => {} }
  const gateNames = new Set([...context.xmlNames.map((name) => name.toLowerCase()), ...XML_DIALECT_GATE_NAMES])
  const candidates = Array.from(gateNames).sort((a, b) => b.length - a.length)
  let pending = ''

  function couldBePartialTag(text) {
    if (!text.startsWith('<')) return false
    const lower = text.toLowerCase()
    for (const name of candidates) {
      const full = `<${name}`
      if (full.startsWith(lower)) return true
      if (
        lower.startsWith(full) &&
        (lower.length === full.length || lower[full.length] === '/' || /\s/.test(lower[full.length]))
      ) {
        return true
      }
    }
    return false
  }

  function validBlock(block) {
    return extractLocalToolCallsFromContent(block, [], toolRefs).embeddedCount > 0
  }

  function drain(final) {
    while (pending) {
      const nextTag = pending.indexOf('<')
      const nextFence = pending.indexOf('`')
      const next = nextTag < 0 ? nextFence : nextFence < 0 ? nextTag : Math.min(nextTag, nextFence)
      if (next < 0) {
        if (pending) onContent(pending)
        pending = ''
        return
      }
      if (next > 0) {
        onContent(pending.slice(0, next))
        pending = pending.slice(next)
        continue
      }
      if (pending[0] === '`') {
        if (pending.length < 3) {
          if (!final) return
          onContent(pending)
          pending = ''
          return
        }
        if (!pending.startsWith('```')) {
          onContent('`')
          pending = pending.slice(1)
          continue
        }
        const fenceMatch = /^```[^\n]*\n([\s\S]*?)```/.exec(pending)
        if (!fenceMatch) {
          if (!final) return
          onContent(pending)
          pending = ''
          return
        }
        const block = fenceMatch[0]
        pending = pending.slice(block.length)
        if (!validBlock(block)) onContent(block)
        continue
      }
      if (/^<function\s*=/i.test(pending)) {
        const specialOpen = /^<function\s*=\s*([A-Za-z_][A-Za-z0-9_.:-]*)\s*>/i.exec(pending)
        if (!specialOpen) {
          if (!final) return
          onContent('<')
          pending = pending.slice(1)
          continue
        }
        const closeMatch = /<\/function\s*>/i.exec(pending.slice(specialOpen[0].length))
        if (!closeMatch) {
          if (!final) return
          onContent(pending)
          pending = ''
          return
        }
        const blockEnd = specialOpen[0].length + closeMatch.index + closeMatch[0].length
        const block = pending.slice(0, blockEnd)
        pending = pending.slice(blockEnd)
        if (!validBlock(block)) onContent(block)
        continue
      }
      const dsmlOpen = matchDsmlOpeningTag(pending)
      if (dsmlOpen) {
        if (!gateNames.has(dsmlOpen.name.toLowerCase())) {
          onContent('<')
          pending = pending.slice(1)
          continue
        }
        if (dsmlOpen.selfClosing) {
          const block = pending.slice(0, dsmlOpen.end)
          pending = pending.slice(dsmlOpen.end)
          if (!validBlock(block)) onContent(block)
          continue
        }
        const dsmlCloseEnd = findDsmlClosingTagEnd(pending, dsmlOpen)
        if (dsmlCloseEnd < 0) {
          if (!final) return
          onContent(pending)
          pending = ''
          return
        }
        const block = pending.slice(0, dsmlCloseEnd)
        pending = pending.slice(dsmlCloseEnd)
        if (!validBlock(block)) onContent(block)
        continue
      }
      if (!final && couldBePartialDsmlTag(pending)) return
      const open = matchXmlOpeningTag(pending, 0)
      if (!open) {
        if (!final && couldBePartialTag(pending)) return
        onContent('<')
        pending = pending.slice(1)
        continue
      }
      const lowerName = open.name.toLowerCase()
      if (!gateNames.has(lowerName)) {
        onContent('<')
        pending = pending.slice(1)
        continue
      }
      if (open.selfClosing) {
        const block = pending.slice(0, open.end)
        pending = pending.slice(open.end)
        if (!validBlock(block)) onContent(block)
        continue
      }
      const closeEnd = findXmlClosingTagEnd(pending, open)
      if (closeEnd < 0) {
        if (!final) return
        onContent(pending)
        pending = ''
        return
      }
      const block = pending.slice(0, closeEnd)
      pending = pending.slice(closeEnd)
      if (!validBlock(block)) onContent(block)
    }
  }

  return {
    push(text) {
      if (!text) return
      pending += String(text)
      drain(false)
    },
    flush() {
      drain(true)
    }
  }
}

export function extractLocalToolCallsFromContent(content, existingToolCalls = [], toolRefs = undefined) {
  const text = typeof content === 'string' ? content : ''
  const existing = normalizeLocalToolCalls(existingToolCalls)
  const found: any[] = []
  let cleaned = text
  let matched = false

  cleaned = cleaned.replace(TOOL_CALL_BLOCK, (_, body) => {
    const calls = tryParseToolPayload(body)
    if (!calls) return _
    found.push(...calls)
    matched = true
    return ''
  })

  if (FENCED_BLOCK.test(text)) {
    cleaned = cleaned.replace(FENCED_BLOCK, (match, body) => {
      const calls = tryParseToolPayload(body)
      if (!calls) return match
      found.push(...calls)
      matched = true
      return ''
    })
  }

  cleaned = cleaned.replace(/```[^\n]*\n([\s\S]*?)```/g, (match, body) => {
    const xml = extractXmlToolCallsFromContent(body, toolRefs)
    if (xml.embeddedCount > 0) {
      found.push(...xml.toolCalls)
      matched = true
      return ''
    }
    return match
  })

  if (!matched) {
    const whole = tryParseToolPayload(text)
    if (whole) {
      found.push(...whole)
      cleaned = ''
      matched = true
    }
  }

  if (cleaned) {
    const xml = extractXmlToolCallsFromContent(cleaned, toolRefs)
    if (xml.embeddedCount > 0) {
      found.push(...xml.toolCalls)
      cleaned = xml.content
      matched = true
    }
  }

  const merged = normalizeLocalToolCalls([...existing, ...found])
  const finalContent = matched && found.length > 0 ? cleaned.trim() : text
  return {
    toolCalls: merged,
    content: finalContent,
    embeddedCount: found.length
  }
}
