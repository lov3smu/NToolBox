import { AI_TOOL_ALLOWLIST_MAX } from './aiBehavior'
import { CUSTOM_PROVIDER_LIMIT } from './customProviders'

export type ConfigArrayKey = 'value' | ((_item: any) => string)

export interface ConfigArrayMergeRule {
  arrayKey: ConfigArrayKey
  arrayMax?: number
}

export const CONFIG_ARRAY_MERGE_RULES: Record<string, ConfigArrayMergeRule> = {
  'ai.fallback.models': { arrayKey: 'value', arrayMax: 5 },
  'ai.agent.tool_allowlist': { arrayKey: 'value', arrayMax: AI_TOOL_ALLOWLIST_MAX },
  'ai.agent.mcp_tool_grants': { arrayKey: 'value', arrayMax: AI_TOOL_ALLOWLIST_MAX },
  'ai.agent.tool_grants': { arrayKey: 'value', arrayMax: AI_TOOL_ALLOWLIST_MAX },
  'ai.local.allow_tools': { arrayKey: 'value', arrayMax: AI_TOOL_ALLOWLIST_MAX },
  'ai.local.block_tools': { arrayKey: 'value', arrayMax: AI_TOOL_ALLOWLIST_MAX },
  'sql_generator.databases': { arrayKey: 'value' },
  'sql_generator.script_types': { arrayKey: (item) => String(item?.name ?? '') },
  'ai.custom_providers': { arrayKey: (item) => String(item?.id ?? ''), arrayMax: CUSTOM_PROVIDER_LIMIT }
}

export function getConfigArrayMergeRule(path: string[]): ConfigArrayMergeRule | undefined {
  return CONFIG_ARRAY_MERGE_RULES[path.join('.')]
}

function isPlainObject(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function sameConfigValue(left: any, right: any): boolean {
  if (Object.is(left, right)) return true
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false
    return left.every((value, index) => sameConfigValue(value, right[index]))
  }
  if (!isPlainObject(left) || !isPlainObject(right)) return false
  const leftKeys = Object.keys(left)
  const rightKeys = Object.keys(right)
  if (leftKeys.length !== rightKeys.length) return false
  return leftKeys.every((key) => Object.hasOwn(right, key) && sameConfigValue(left[key], right[key]))
}

function getArrayItemKey(item: any, arrayKey: ConfigArrayKey): string {
  if (arrayKey === 'value') {
    if (typeof item === 'string') return item
    const serialized = JSON.stringify(item)
    return serialized === undefined ? '' : serialized
  }
  return arrayKey(item)
}

function toKeyedMap(values: any[], arrayKey: ConfigArrayKey): Map<string, any> | null {
  const result = new Map<string, any>()
  for (const item of values) {
    const key = getArrayItemKey(item, arrayKey)
    if (!key || result.has(key)) return null
    result.set(key, item)
  }
  return result
}

function sameOptionalValue(base: Map<string, any>, value: Map<string, any>, key: string) {
  const baseHas = base.has(key)
  const valueHas = value.has(key)
  if (baseHas !== valueHas) return false
  return !baseHas || sameConfigValue(base.get(key), value.get(key))
}

/**
 * Applies local array edits (base -> local) to the latest external array.
 * Returns null when element identities are invalid or the result exceeds the
 * configured field limit, so callers can keep their existing fallback.
 */
export function mergeConfigArrayValues({
  baseline,
  local,
  external,
  arrayKey,
  arrayMax
}: {
  baseline: any
  local: any
  external: any
  arrayKey: ConfigArrayKey
  arrayMax?: number
}): { value: any[]; conflicts: string[] } | null {
  if (!Array.isArray(baseline) || !Array.isArray(local) || !Array.isArray(external)) return null
  const baselineMap = toKeyedMap(baseline, arrayKey)
  const localMap = toKeyedMap(local, arrayKey)
  const externalMap = toKeyedMap(external, arrayKey)
  if (!baselineMap || !localMap || !externalMap) return null

  const result: any[] = []
  for (const [key, localItem] of localMap) {
    const localChanged = !sameOptionalValue(baselineMap, localMap, key)
    if (localChanged) {
      result.push(localItem)
    } else if (externalMap.has(key)) {
      result.push(externalMap.get(key))
    }
  }

  for (const [key, externalItem] of externalMap) {
    if (localMap.has(key) || baselineMap.has(key)) continue
    result.push(externalItem)
  }
  if (arrayMax !== undefined && result.length > arrayMax) return null

  const keys = new Set([...baselineMap.keys(), ...localMap.keys(), ...externalMap.keys()])
  const conflicts: string[] = []
  for (const key of keys) {
    const localChanged = !sameOptionalValue(baselineMap, localMap, key)
    const externalChanged = !sameOptionalValue(baselineMap, externalMap, key)
    if (!localChanged || !externalChanged) continue
    if (sameOptionalValue(localMap, externalMap, key)) continue
    conflicts.push(key)
  }

  return { value: result, conflicts }
}
