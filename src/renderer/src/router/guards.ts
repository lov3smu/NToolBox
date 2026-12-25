import type { Router } from 'vue-router'
import { getToolModuleByPath } from '@shared/toolModules/index.js'
import { disabledToolModules } from '@/composables/toolModuleState'

export function setupGuards(router: Router) {
  router.beforeEach((to) => {
    const module = getToolModuleByPath(to.path)
    if (module && disabledToolModules.value.includes(module.id)) return { path: '/' }
    return true
  })

  router.afterEach((to) => {
    const title = typeof to.meta.title === 'string' ? to.meta.title : ''
    document.title = title ? `${title} - NToolBox` : 'NToolBox'
  })
}
