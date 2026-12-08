export const CUSTOM_PROVIDER_PREFIX = 'custom_'
export const CUSTOM_PROVIDER_LIMIT = 20
export const CUSTOM_PROVIDER_NAME_MAX = 60

export function isCustomProviderId(value) {
  return (
    typeof value === 'string' &&
    value.startsWith(CUSTOM_PROVIDER_PREFIX) &&
    value.length > CUSTOM_PROVIDER_PREFIX.length
  )
}

export function normalizeCustomProviders(raw = undefined) {
  if (!Array.isArray(raw)) return []
  const seen = new Set()
  const result: any[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    if (!isCustomProviderId(id) || seen.has(id)) continue
    seen.add(id)
    const name =
      typeof item.name === 'string' && item.name.trim()
        ? item.name.trim().slice(0, CUSTOM_PROVIDER_NAME_MAX)
        : '自定义服务商'
    result.push({ id, name })
    if (result.length >= CUSTOM_PROVIDER_LIMIT) break
  }
  return result
}

export function createCustomProviderId(existingIds: any[] = []) {
  const used = new Set(Array.isArray(existingIds) ? existingIds : [])
  for (let i = 0; i < 50; i += 1) {
    const id = `${CUSTOM_PROVIDER_PREFIX}${Math.random().toString(36).slice(2, 8)}`
    if (!used.has(id)) return id
  }
  return `${CUSTOM_PROVIDER_PREFIX}${Date.now().toString(36)}`
}
