import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { IPC_CHANNELS, IPC_EVENTS, IPC_METHODS, IPC_LISTENERS } from '../src/shared/ipc'
import { IPC_ORDER } from '../src/shared/ipc/compatOrder'
import { ipcDomains } from '../src/shared/ipc/domains'

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8')
const ipcDomainRoot = path.join(process.cwd(), 'src/shared/ipc')

function ipcDomainFiles() {
  const readDir = (scope) =>
    fs
      .readdirSync(path.join(ipcDomainRoot, scope))
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
      .map((file) => path.join(ipcDomainRoot, scope, file))
  return [...readDir('host'), ...readDir('module'), path.join(ipcDomainRoot, 'common.ts')]
}

describe('IPC contract', () => {
  it('defines a unique channel for every method', () => {
    const channelValues = Object.values(IPC_CHANNELS)
    expect(new Set(channelValues).size).toBe(channelValues.length)
    expect(new Set(IPC_METHODS.map((method) => method.name)).size).toBe(IPC_METHODS.length)
    expect(IPC_METHODS).toHaveLength(channelValues.length)
  })

  it('resolves every method to its channel and fallback', () => {
    for (const method of IPC_METHODS) {
      expect(method.channel, method.name).toBe(IPC_CHANNELS[method.name])
      expect(method.channel, method.name).toBeTruthy()
      expect(method, method.name).toHaveProperty('fallback')
    }
  })

  it('defines unique event listeners', () => {
    const channels = Object.values(IPC_EVENTS)
    expect(new Set(channels).size).toBe(channels.length)
    expect(new Set(IPC_LISTENERS.map((listener) => listener.name)).size).toBe(IPC_LISTENERS.length)
    for (const listener of IPC_LISTENERS) {
      expect(listener.channel).toBeTruthy()
    }
  })

  it('registers every contract channel in the main process', () => {
    const handlersDir = path.join(process.cwd(), 'src/main/ipc/handlers')
    const source = fs
      .readdirSync(handlersDir)
      .filter((file) => file.endsWith('.ts'))
      .map((file) => fs.readFileSync(path.join(handlersDir, file), 'utf8'))
      .join('\n')
    for (const method of IPC_METHODS) {
      expect(source, method.channel).toContain(`handle(IPC_CHANNELS.${method.name},`)
    }
  })

  it('keeps channel literals out of preload and renderer API', () => {
    const preload = read('src/preload/index.ts')
    const rendererApi = read('src/renderer/src/ipc/index.ts')

    for (const channel of Object.values(IPC_CHANNELS)) {
      expect(preload).not.toContain(`'${channel}'`)
      expect(rendererApi).not.toContain(`'${channel}'`)
    }
    for (const channel of Object.values(IPC_EVENTS)) {
      expect(preload).not.toContain(`'${channel}'`)
    }
  })

  it('composes the public exports from all domain fragments', () => {
    const channels = ipcDomains.flatMap((domain) => Object.entries(domain.channels ?? {}))
    const methods = ipcDomains.flatMap((domain) => domain.methods ?? [])
    const events = ipcDomains.flatMap((domain) => Object.entries(domain.events ?? {}))
    const listeners = ipcDomains.flatMap((domain) => domain.listeners ?? [])

    expect(new Set(channels.map(([name]) => name)).size).toBe(channels.length)
    expect(new Set(methods.map(([name]) => name)).size).toBe(methods.length)
    expect(new Set(events.map(([name]) => name)).size).toBe(events.length)
    expect(new Set(listeners.map(([name]) => name)).size).toBe(listeners.length)
    expect(Object.fromEntries(channels)).toEqual(IPC_CHANNELS)
    expect(Object.fromEntries(events)).toEqual(IPC_EVENTS)

    const methodsByName = new Map(IPC_METHODS.map((method) => [method.name, method]))
    expect(methods).toHaveLength(IPC_METHODS.length)
    for (const [name, fallback] of methods) {
      const method = methodsByName.get(name)
      expect(method, name).toBeTruthy()
      expect(method.channel, name).toBe(IPC_CHANNELS[name])
      expect(method.fallback, name).toEqual(fallback)
    }

    const listenersByName = new Map(IPC_LISTENERS.map((listener) => [listener.name, listener]))
    expect(listeners).toHaveLength(IPC_LISTENERS.length)
    for (const [name, event] of listeners) {
      const listener = listenersByName.get(name)
      expect(listener, name).toBeTruthy()
      expect(listener.channel, name).toBe(IPC_EVENTS[event])
    }
  })

  it('keeps public contract aggregates and entries frozen', () => {
    expect(Object.isFrozen(IPC_CHANNELS)).toBe(true)
    expect(Object.isFrozen(IPC_METHODS)).toBe(true)
    expect(Object.isFrozen(IPC_EVENTS)).toBe(true)
    expect(Object.isFrozen(IPC_LISTENERS)).toBe(true)
    for (const method of IPC_METHODS) expect(Object.isFrozen(method), method.name).toBe(true)
    for (const listener of IPC_LISTENERS) expect(Object.isFrozen(listener), listener.name).toBe(true)
  })

  it('preserves the legacy aggregate order through the compatibility manifest', () => {
    expect(IPC_ORDER.channels).toEqual(Object.keys(IPC_CHANNELS))
    expect(IPC_ORDER.methods).toEqual(IPC_METHODS.map((method) => method.name))
    expect(IPC_ORDER.events).toEqual(Object.keys(IPC_EVENTS))
    expect(IPC_ORDER.listeners).toEqual(IPC_LISTENERS.map((listener) => listener.name))
    for (const names of [IPC_ORDER.channels, IPC_ORDER.methods, IPC_ORDER.events, IPC_ORDER.listeners]) {
      expect(new Set(names).size).toBe(names.length)
    }
  })

  it('keeps domain fragments dependent only on the shared IPC core', () => {
    const core = path.join(ipcDomainRoot, 'core.ts')
    for (const file of ipcDomainFiles()) {
      const body = fs.readFileSync(file, 'utf8')
      for (const match of body.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
        const target = path.resolve(path.dirname(file), match[1].replace(/\.js$/, '.ts'))
        expect(target, `${path.relative(process.cwd(), file)} imports ${match[1]}`).toBe(core)
      }
      expect(body, path.relative(process.cwd(), file)).not.toMatch(/import\s*\(|require\(/)
    }
    expect(fs.readFileSync(core, 'utf8')).not.toMatch(/from\s+['"]\./)
  })

  it('registers every domain fragment in the aggregation registry', () => {
    const registry = read('src/shared/ipc/domains.ts')
    for (const file of ipcDomainFiles()) {
      const relative = path.relative(ipcDomainRoot, file).split(path.sep).join('/').replace(/\.ts$/, '.js')
      const [scope, id] = relative.replace(/\.js$/, '').split('/')
      const identifier =
        scope === 'host' || scope === 'module'
          ? scope +
            id
              .split('-')
              .map((part) => part[0].toUpperCase() + part.slice(1))
              .join('')
          : 'common'
      expect(registry, relative).toContain(`from './${relative}'`)
      expect(registry, identifier).toContain(`  ${identifier}.domain`)
    }
  })
})
