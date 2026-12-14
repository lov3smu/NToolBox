import type { RouteRecordRaw } from 'vue-router'
import { toolModuleManifests } from '@shared/toolModules/index.js'
import { PLUGIN_DEVELOPMENT_HELP_PATH } from '@shared/help'

type ToolViewModule = {
  moduleId?: string
  loadView?: () => Promise<any>
}

const viewModules = import.meta.glob<ToolViewModule>('../views/*/module.ts', { eager: true })
const viewById = new Map<string, () => Promise<any>>()
for (const viewModule of Object.values(viewModules)) {
  if (viewModule.moduleId && typeof viewModule.loadView === 'function') {
    viewById.set(viewModule.moduleId, viewModule.loadView)
  }
}

const missingViews = toolModuleManifests.filter((module) => !viewById.has(module.id))
if (missingViews.length) {
  throw new Error(`Tool module views are missing: ${missingViews.map((module) => module.id).join(', ')}`)
}

const toolRoutes: RouteRecordRaw[] = toolModuleManifests.map((module) => ({
  path: module.path,
  name: module.routeName,
  meta: { title: module.routeName },
  component: viewById.get(module.id)!
}))

const hostRoutes: RouteRecordRaw[] = [
  {
    path: '/plugin-module/:plugin/:module',
    name: 'PluginModule',
    meta: { title: 'PluginModule' },
    component: () => import('@/views/plugin-module/index.vue')
  },
  {
    path: PLUGIN_DEVELOPMENT_HELP_PATH,
    name: 'PluginDevelopmentHelp',
    meta: { title: 'PluginDevelopmentHelp' },
    component: () => import('@/views/help/index.vue')
  }
]

export const routes: RouteRecordRaw[] = [...toolRoutes, ...hostRoutes]
