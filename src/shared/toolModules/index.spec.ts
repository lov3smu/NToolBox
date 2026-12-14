import { describe, expect, it } from 'vitest'
import {
  getSkillOwnerModules,
  getToolModuleById,
  getToolModuleByPath,
  isSkillAvailable,
  listToolModules,
  normalizeDisabledToolModules
} from './index'
import { tools } from '../navTools'

describe('tool module registry', () => {
  it('registers every page with unique ids, paths and route names', () => {
    const modules = listToolModules()
    expect(modules.length).toBeGreaterThanOrEqual(34)
    expect(new Set(modules.map((module) => module.id)).size).toBe(modules.length)
    expect(new Set(modules.map((module) => module.path)).size).toBe(modules.length)
    expect(new Set(modules.map((module) => module.routeName)).size).toBe(modules.length)
    expect(modules.every((module) => module.id && module.path.startsWith('/'))).toBe(true)
  })

  it('keeps the navigation tools derived from the module manifests', () => {
    const modules = listToolModules()
    expect(tools.map((tool) => tool.path)).toEqual(modules.map((module) => module.path))
    expect(tools.map((tool) => tool.name)).toEqual(modules.map((module) => module.name))
    expect(getToolModuleByPath('/json-parser')?.id).toBe('json-parser')
    expect(getToolModuleById('terminal')?.path).toBe('/terminal')
    expect(getToolModuleById('missing')).toBeNull()
  })

  it('keeps module capability page surfaces aligned with the module path', () => {
    const contributions = listToolModules().flatMap((module) =>
      (module.capabilities || []).map((capability) => ({ module, capability }))
    )
    expect(contributions.length).toBeGreaterThanOrEqual(7)
    for (const { module, capability } of contributions) {
      if (capability.surfaces.page) {
        expect(capability.surfaces.page.path, capability.id).toBe(module.path)
      }
    }
  })

  it('declares valid module dependencies', () => {
    const ids = new Set(listToolModules().map((module) => module.id))
    for (const module of listToolModules()) {
      for (const dependency of module.dependencies || []) {
        expect(ids.has(dependency), `${module.id} -> ${dependency}`).toBe(true)
        expect(dependency).not.toBe(module.id)
      }
    }
  })

  it('marks core modules and normalizes disabled module ids', () => {
    const byId = new Map(listToolModules().map((module) => [module.id, module]))
    expect(byId.get('home')?.core).toBe(true)
    expect(byId.get('market')?.core).toBe(true)
    expect(byId.get('settings')?.core).toBe(true)
    expect(byId.get('json-parser')?.core).toBeUndefined()
    expect(normalizeDisabledToolModules(['json-parser', 'json-parser', 'home', 'missing', 'chat'])).toEqual([
      'json-parser',
      'chat'
    ])
    expect(normalizeDisabledToolModules('bad')).toEqual([])
  })

  it('lets modules own built-in skills and honors module disabled state', () => {
    expect(getSkillOwnerModules('db-query').map((module) => module.id)).toEqual(['database'])
    expect(getSkillOwnerModules('toolbox').length).toBeGreaterThan(1)
    expect(isSkillAvailable('timestamp', ['unixtimestamp'])).toBe(false)
    expect(isSkillAvailable('timestamp', [])).toBe(true)
    expect(isSkillAvailable('toolbox', ['json-parser'])).toBe(true)
    expect(isSkillAvailable('web-search', ['json-parser'])).toBe(true)
  })
})
