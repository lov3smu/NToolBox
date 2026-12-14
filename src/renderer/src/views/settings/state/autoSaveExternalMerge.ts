import { mergeConfigArrayValues, sameConfigValue } from '@shared/configArrayMerge'
import type { ConfigArrayKey } from '@shared/configArrayMerge'

export interface AutoSaveMergeEntry {
  path: string[]
  external: (_config: any) => unknown
  apply: (_value: any) => void
  arrayKey?: ConfigArrayKey
  arrayMax?: number
}

export interface AutoSaveMergeResult {
  externalPayload: any
  conflicts: string[][]
}

function isPlainObject(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function cloneValue(value: any): any {
  if (Array.isArray(value)) return value.map(cloneValue)
  if (isPlainObject(value)) {
    const clone: Record<string, any> = {}
    for (const key of Object.keys(value)) clone[key] = cloneValue(value[key])
    return clone
  }
  return value
}

export function getMergePathValue(source: any, path: string[]) {
  let current = source
  for (const segment of path) {
    if (current === null || current === undefined) return undefined
    current = current[segment]
  }
  return current
}

function setMergePathValue(target: any, path: string[], value: any) {
  let current = target
  for (const segment of path.slice(0, -1)) {
    if (!isPlainObject(current[segment])) current[segment] = {}
    current = current[segment]
  }
  current[path[path.length - 1]] = value
}

export const sameMergeValue = sameConfigValue

export function mergeAutoSaveConfig({
  baseline,
  local,
  entries,
  config
}: {
  baseline: any
  local: any
  entries: AutoSaveMergeEntry[]
  config: any
}): AutoSaveMergeResult {
  const externalPayload = cloneValue(local)
  const conflicts: string[][] = []

  for (const entry of entries) {
    const baselineValue = getMergePathValue(baseline, entry.path)
    const localValue = getMergePathValue(local, entry.path)
    const externalValue = entry.external(config)
    const localClean = sameMergeValue(localValue, baselineValue)
    const externalChanged = !sameMergeValue(externalValue, baselineValue)

    if (!sameMergeValue(localValue, externalValue) && localClean) {
      entry.apply(externalValue)
    } else if (!localClean && externalChanged && !sameMergeValue(localValue, externalValue)) {
      const merged = entry.arrayKey
        ? mergeConfigArrayValues({
            baseline: baselineValue,
            local: localValue,
            external: externalValue,
            arrayKey: entry.arrayKey,
            arrayMax: entry.arrayMax
          })
        : null
      if (merged) {
        if (!sameMergeValue(merged.value, localValue)) entry.apply(merged.value)
        for (const key of merged.conflicts) conflicts.push([...entry.path, key])
      } else {
        conflicts.push(entry.path)
      }
    }

    setMergePathValue(externalPayload, entry.path, externalValue)
  }

  return { externalPayload, conflicts }
}
