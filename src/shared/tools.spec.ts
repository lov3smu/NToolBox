import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  tools,
  dashboardTools,
  SETTINGS_PATH,
  getToolByPath,
  getToolsByMenuGroup,
  getTrayTopTools,
  getTrayTools,
  searchTools,
  getDashboardTools,
  getSplitTools,
  getVisibleTools,
  getToolAccelerator,
  getRecentTools,
  addToRecent,
  RECENT_TOOLS_KEY,
  MAX_RECENT,
  RECENT_TOOLS_LIMIT_OPTIONS,
  normalizeRecentToolsLimit,
  setRecentToolsLimit,
  getRecentToolsLimit
} from './navTools'
import { listToolModules } from './toolModules/index.js'

const modulePaths = listToolModules().map((module) => module.path)

describe('tool registry', () => {
  it('declares the expected fields for every tool', () => {
    for (const tool of tools) {
      expect(tool.name, JSON.stringify(tool)).toBeTruthy()
      expect(tool.description).toBeTruthy()
      expect(tool.path.startsWith('/')).toBe(true)
      expect(tool.icon).toContain('<svg')
      expect(['file', 'primary', 'dev', 'content', 'system', 'settings', 'extensions']).toContain(tool.menuGroup)
    }
  })

  it('uses unique paths, shortcut keys and accelerators', () => {
    expect(new Set(tools.map((tool) => tool.path)).size).toBe(tools.length)

    const accelerators = tools.filter((tool) => tool.accelerator).map((tool) => tool.accelerator)
    expect(new Set(accelerators).size).toBe(accelerators.length)

    const shortcutKeys = tools.filter((tool) => tool.shortcutKey).map((tool) => tool.shortcutKey)
    expect(new Set(shortcutKeys).size).toBe(shortcutKeys.length)
  })

  it('keeps registry paths aligned with the tool module manifests', () => {
    expect(new Set(tools.map((tool) => tool.path))).toEqual(new Set(modulePaths))
  })

  it('excludes the dashboard and extension pages from dashboardTools and includes settings', () => {
    const extensionTools = tools.filter((tool) => tool.menuGroup === 'extensions')
    expect(extensionTools.length).toBeGreaterThan(0)
    expect(dashboardTools).toHaveLength(tools.filter((tool) => !tool.hidden).length - 1 - extensionTools.length)
    expect(dashboardTools.some((tool) => tool.path === '/')).toBe(false)
    expect(dashboardTools.some((tool) => tool.path === '/market')).toBe(false)
    expect(dashboardTools.some((tool) => tool.path === SETTINGS_PATH)).toBe(true)
  })

  it('surfaces the knowledge base page in navigation, dashboard and search', () => {
    expect(tools.filter((tool) => tool.hidden)).toEqual([])
    const memory = getToolByPath('/memory')
    expect(memory?.name).toBe('外挂知识库')
    expect(dashboardTools.some((item) => item.path === '/memory')).toBe(true)
    expect(getToolsByMenuGroup('primary').some((item) => item.path === '/memory')).toBe(true)
    expect(searchTools('知识库').some((item) => item.path === '/memory')).toBe(true)
  })

  it('derives menu, tray and lookup collections from the registry', () => {
    expect(getToolByPath('/chat')?.name).toBe('AI助手')
    expect(getToolsByMenuGroup('primary').every((tool) => tool.menuGroup === 'primary')).toBe(true)
    expect(getTrayTopTools().every((tool) => tool.trayGroup === 'top')).toBe(true)
    expect(getTrayTools().every((tool) => tool.trayGroup === 'tools')).toBe(true)
    expect(getToolsByMenuGroup('extensions').map((tool) => tool.path)).toEqual(['/market', '/plugin-modules'])
    expect(searchTools('JSON').map((tool) => tool.path)).toContain('/json-parser')
    expect(searchTools('json 美化').map((tool) => tool.path)).toContain('/json-parser')
    expect(searchTools('password').map((tool) => tool.path)).toContain('/password-manager')
    expect(searchTools('开发工具').map((tool) => tool.path)).toContain('/regex-tester')
    expect(searchTools('开发工具').map((tool) => tool.path)).not.toContain('/markdown-editor')
    expect(getToolAccelerator(getToolByPath('/chat'))).toBeUndefined()
    expect(getToolAccelerator(getToolByPath('/database'))).toBeUndefined()
    expect(getToolAccelerator({ shortcutKey: 'settings', accelerator: 'CmdOrCtrl+,' }, { settings: 'Alt+S' })).toBe(
      'Alt+S'
    )
    expect(getToolAccelerator({ shortcutKey: 'settings', accelerator: 'CmdOrCtrl+,' }, {})).toBe('CmdOrCtrl+,')
    expect(getToolAccelerator({ shortcutKey: 'settings', accelerator: 'CmdOrCtrl+,' }, { settings: '' })).toBe('')
  })

  it('filters disabled modules from navigation collections', () => {
    expect(getVisibleTools(['json-parser']).some((tool) => tool.path === '/json-parser')).toBe(false)
    expect(getVisibleTools(['json-parser']).some((tool) => tool.path === '/yaml-editor')).toBe(true)
    expect(getDashboardTools(['json-parser']).some((tool) => tool.path === '/json-parser')).toBe(false)
    expect(getSplitTools(['json-parser']).some((tool) => tool.path === '/json-parser')).toBe(false)
    expect(getToolsByMenuGroup('dev', ['json-parser']).some((tool) => tool.path === '/json-parser')).toBe(false)
    expect(searchTools('json', ['json-parser']).some((tool) => tool.path === '/json-parser')).toBe(false)
  })
})

describe('recent tools', () => {
  let store

  beforeEach(() => {
    store = new Map()
    globalThis.localStorage = {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      clear: () => store.clear()
    }
  })

  afterEach(() => {
    setRecentToolsLimit(MAX_RECENT)
    delete globalThis.localStorage
  })

  it('never records the dashboard', () => {
    addToRecent(getToolByPath('/'))
    expect(store.has(RECENT_TOOLS_KEY)).toBe(false)
    expect(getRecentTools()).toEqual([])
  })

  it('never records hidden pages', () => {
    addToRecent({ path: '/memory', menuGroup: 'primary', hidden: true })
    expect(store.has(RECENT_TOOLS_KEY)).toBe(false)
  })

  it('drops legacy dashboard entries', () => {
    store.set(RECENT_TOOLS_KEY, JSON.stringify(['/', '/chat']))
    expect(getRecentTools().map((tool) => tool.path)).toEqual(['/chat'])
  })

  it('records unique tools in most-recent order', () => {
    addToRecent(getToolByPath('/chat'))
    addToRecent(getToolByPath('/password-manager'))
    addToRecent(getToolByPath('/chat'))

    expect(getRecentTools().map((tool) => tool.path)).toEqual(['/chat', '/password-manager'])

    addToRecent(getToolByPath('/cron'))
    addToRecent(getToolByPath('/yaml-editor'))
    expect(getRecentTools()).toHaveLength(MAX_RECENT)
    expect(getRecentTools().map((tool) => tool.path)).toEqual(
      ['/yaml-editor', '/cron', '/chat', '/password-manager'].slice(0, MAX_RECENT)
    )
  })

  it('limits the stored recent list to the configured count', () => {
    expect(RECENT_TOOLS_LIMIT_OPTIONS.map((option) => option.value)).toEqual([2, 3, 4, 5, 6, 8])
    expect(normalizeRecentToolsLimit(6)).toBe(6)
    expect(normalizeRecentToolsLimit(1)).toBe(2)
    expect(normalizeRecentToolsLimit(99)).toBe(8)
    expect(normalizeRecentToolsLimit('abc')).toBe(MAX_RECENT)

    setRecentToolsLimit(2)
    expect(getRecentToolsLimit()).toBe(2)
    addToRecent(getToolByPath('/chat'))
    addToRecent(getToolByPath('/password-manager'))
    addToRecent(getToolByPath('/cron'))
    expect(getRecentTools().map((tool) => tool.path)).toEqual(['/cron', '/password-manager'])

    setRecentToolsLimit(6)
    expect(getRecentTools()).toHaveLength(2)
  })
})
