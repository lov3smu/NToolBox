import type { Router } from 'vue-router'

export function setupGuards(router: Router) {
  router.afterEach((to) => {
    const title = typeof to.meta.title === 'string' ? to.meta.title : ''
    document.title = title ? `${title} - NToolBox` : 'NToolBox'
  })
}
