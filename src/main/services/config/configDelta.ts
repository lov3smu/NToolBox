import { getConfigArrayMergeRule, mergeConfigArrayValues, sameConfigValue } from '../../../shared/configArrayMerge'

function isPlainObject(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Computes the leaf-level patch that turns `base` into `next`. Keys removed
 * from `next` are omitted, matching mergeConfig's behavior of keeping them.
 */
export function buildConfigDelta(base: any, next: any, current?: any): any {
  return buildConfigDeltaAt(base, next, current, [])
}

function buildConfigDeltaAt(base: any, next: any, current: any, path: string[]): any {
  if (!isPlainObject(base) || !isPlainObject(next)) return next

  const delta: Record<string, any> = {}
  const keys = new Set([...Object.keys(base), ...Object.keys(next)])
  for (const key of keys) {
    if (!Object.hasOwn(next, key)) continue
    const nextValue = next[key]
    if (nextValue === undefined) continue

    const hasBase = Object.hasOwn(base, key)
    const baseValue = base[key]
    const keyPath = [...path, key]
    if (hasBase && isPlainObject(baseValue) && isPlainObject(nextValue)) {
      const currentValue = isPlainObject(current) && Object.hasOwn(current, key) ? current[key] : undefined
      const child = buildConfigDeltaAt(baseValue, nextValue, currentValue, keyPath)
      if (Object.keys(child).length > 0) delta[key] = child
      continue
    }

    if (current !== undefined && hasBase && Array.isArray(baseValue) && Array.isArray(nextValue)) {
      const rule = getConfigArrayMergeRule(keyPath)
      if (rule) {
        if (sameConfigValue(baseValue, nextValue)) continue
        const currentValue = isPlainObject(current) && Object.hasOwn(current, key) ? current[key] : undefined
        if (Array.isArray(currentValue) && !sameConfigValue(currentValue, baseValue)) {
          const merged = mergeConfigArrayValues({
            baseline: baseValue,
            local: nextValue,
            external: currentValue,
            arrayKey: rule.arrayKey,
            arrayMax: rule.arrayMax
          })
          delta[key] = merged ? merged.value : nextValue
        } else {
          delta[key] = nextValue
        }
        continue
      }
    }

    if (!hasBase) {
      delta[key] = nextValue
      continue
    }
    if (!sameConfigValue(baseValue, nextValue)) delta[key] = nextValue
  }
  return delta
}
