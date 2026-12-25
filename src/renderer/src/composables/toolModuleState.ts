import { ref } from 'vue'
import { getToolModuleByPath } from '@shared/toolModules/index.js'

export const disabledToolModules = ref<string[]>([])

export function setDisabledToolModules(ids: unknown) {
  disabledToolModules.value = Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
}

export function isToolModulePathEnabled(path: string) {
  const module = getToolModuleByPath(path)
  return !module || !disabledToolModules.value.includes(module.id)
}
