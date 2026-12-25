import { describe, expect, it } from 'vitest'
import { routes } from './routes'
import { listToolModules } from '@shared/toolModules/index.js'

describe('module routes', () => {
  it('builds one route for every registered tool module', () => {
    const modules = listToolModules()
    const hostRouteNames = new Set(['PluginModule', 'PluginDevelopmentHelp'])
    const toolRoutes = routes.filter((route) => !hostRouteNames.has(route.name as string))
    expect(toolRoutes.map((route) => route.path)).toEqual(modules.map((module) => module.path))
    expect(toolRoutes.map((route) => route.name)).toEqual(modules.map((module) => module.routeName))
    expect(routes.some((route) => route.name === 'PluginModule')).toBe(true)
    expect(routes.some((route) => route.name === 'PluginDevelopmentHelp')).toBe(true)
    expect(routes.every((route) => typeof route.component === 'function')).toBe(true)
  })
})
