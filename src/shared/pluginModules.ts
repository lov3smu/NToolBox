const PLUGIN_MODULE_REF_PATTERN = /^[a-z0-9][a-z0-9-]{0,31}\/[a-z0-9][a-z0-9-]{0,31}$/

export function pluginModuleKey(pluginName, moduleId) {
  return `${String(pluginName ?? '')
    .trim()
    .toLowerCase()}/${String(moduleId ?? '')
    .trim()
    .toLowerCase()}`
}

export function isPluginModuleKey(value) {
  return typeof value === 'string' && PLUGIN_MODULE_REF_PATTERN.test(value.trim().toLowerCase())
}

export function normalizeDisabledPluginModules(raw) {
  if (!Array.isArray(raw)) return []
  const result: string[] = []
  for (const item of raw) {
    const key = typeof item === 'string' ? item.trim().toLowerCase() : ''
    if (!PLUGIN_MODULE_REF_PATTERN.test(key) || result.includes(key)) continue
    result.push(key)
  }
  return result
}

export function isPluginModuleDisabled(pluginName, moduleId, disabled: readonly string[] = []) {
  if (!Array.isArray(disabled) || !disabled.length) return false
  return disabled.includes(pluginModuleKey(pluginName, moduleId))
}
