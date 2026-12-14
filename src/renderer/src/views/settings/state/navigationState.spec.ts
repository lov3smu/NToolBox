// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, reactive, ref } from 'vue'
import { createNavigationState } from './navigationState'

const mocks = vi.hoisted(() => ({
  usePaneResize: vi.fn(),
  onSettingsTab: vi.fn()
}))

vi.mock('@/composables', () => ({ usePaneResize: mocks.usePaneResize }))
vi.mock('@/ipc', () => ({ onSettingsTab: mocks.onSettingsTab }))

let scope: ReturnType<typeof effectScope> | null = null
let nav: any = null
let route: any = null
let router: any = null
let flush: ReturnType<typeof vi.fn> = vi.fn(async () => true)
let getKind: ReturnType<typeof vi.fn> = vi.fn(() => 'general')
let settingsTabCallback: ((_tab: string) => void) | null = null
let unsubscribe: ReturnType<typeof vi.fn> | null = null
let currentKind = 'general'

function setupNavigation(query: Record<string, any> = {}) {
  currentKind = 'general'
  route = reactive({ query: { ...query } })
  router = { replace: vi.fn(async () => undefined) }
  flush = vi.fn(async () => true)
  getKind = vi.fn(() => currentKind)
  unsubscribe = vi.fn()
  mocks.onSettingsTab.mockImplementation((callback: (_tab: string) => void) => {
    settingsTabCallback = callback
    return unsubscribe
  })
  mocks.usePaneResize.mockImplementation(() => ({
    size: ref(176),
    resizing: ref(false),
    startResize: vi.fn(),
    onKeydown: vi.fn()
  }))
  scope = effectScope()
  nav = scope.run(() => createNavigationState({ route, router, flush, getKind }))
  return nav
}

beforeEach(() => {
  vi.clearAllMocks()
  currentKind = 'general'
  settingsTabCallback = null
  unsubscribe = null
  route = null
  router = null
  nav = null
  scope = null
})

afterEach(() => {
  nav?.dispose?.()
  scope?.stop()
  nav = null
  scope = null
  route = null
  router = null
  settingsTabCallback = null
  unsubscribe = null
})

describe('createNavigationState', () => {
  it.each([
    ['database-editor', 'database-client'],
    ['database', 'sql-generator'],
    ['scripttype', 'sql-generator'],
    ['mcp', 'extensions'],
    ['storage', 'storage']
  ])('resolves the initial tab query %s to %s', (query, expected) => {
    setupNavigation({ tab: query })
    nav.initTabFromQuery()
    expect(nav.activeTab.value).toBe(expected)
  })

  it('ignores an unknown initial tab query', () => {
    setupNavigation({ tab: 'missing-tab' })
    nav.initTabFromQuery()
    expect(nav.activeTab.value).toBe('general')
  })

  it('flushes the old kind before switching tabs and syncs query/history after the switch', () => {
    setupNavigation()
    const tabsSeenByFlush: string[] = []
    flush.mockImplementation(() => {
      tabsSeenByFlush.push(nav.activeTab.value)
      return Promise.resolve(true)
    })

    nav.selectTab('api')

    expect(tabsSeenByFlush).toEqual(['general'])
    expect(flush).toHaveBeenCalledWith(false, 'general')
    expect(nav.activeTab.value).toBe('api')
    expect(nav.tabHistory.value).toEqual(['general'])
    expect(nav.canGoBackTab.value).toBe(true)
    expect(router.replace).toHaveBeenCalledWith({ query: { tab: 'api' } })
  })

  it('flushes the old kind for local back and forward navigation', () => {
    setupNavigation()
    nav.selectTab('api')
    nav.selectTab('storage')
    flush.mockClear()
    const tabsSeenByFlush: string[] = []
    flush.mockImplementation(() => {
      tabsSeenByFlush.push(nav.activeTab.value)
      return Promise.resolve(true)
    })
    currentKind = 'storage'

    nav.goBackTab()

    expect(tabsSeenByFlush).toEqual(['storage'])
    expect(flush).toHaveBeenCalledWith(false, 'storage')
    expect(nav.activeTab.value).toBe('api')
    expect(nav.canGoForwardTab.value).toBe(true)

    flush.mockClear()
    currentKind = 'api'
    nav.goForwardTab()
    expect(tabsSeenByFlush).toEqual(['storage', 'api'])
    expect(flush).toHaveBeenCalledWith(false, 'api')
    expect(nav.activeTab.value).toBe('storage')
  })

  it('switches tabs and clears history when route.query.tab changes', async () => {
    setupNavigation({ tab: 'general' })
    route.query.tab = 'mcp'
    await nextTick()

    expect(flush).toHaveBeenCalledWith(false, 'general')
    expect(nav.activeTab.value).toBe('extensions')
    expect(nav.tabHistory.value).toEqual([])
    expect(nav.tabForwardHistory.value).toEqual([])
    expect(flush).toHaveBeenCalledTimes(1)
  })

  it('ignores invalid route.query.tab changes', async () => {
    setupNavigation({ tab: 'general' })
    route.query.tab = 'missing-tab'
    await nextTick()

    expect(flush).not.toHaveBeenCalled()
    expect(nav.activeTab.value).toBe('general')
  })

  it('handles settingsTab events, syncs the canonical query, and disposes its listener', () => {
    setupNavigation()
    expect(settingsTabCallback).toBeTypeOf('function')
    const tabsSeenByFlush: string[] = []
    flush.mockImplementation(() => {
      tabsSeenByFlush.push(nav.activeTab.value)
      return Promise.resolve(true)
    })

    settingsTabCallback?.('mcp')

    expect(tabsSeenByFlush).toEqual(['general'])
    expect(flush).toHaveBeenCalledWith(false, 'general')
    expect(nav.activeTab.value).toBe('extensions')
    expect(nav.tabHistory.value).toEqual([])
    expect(router.replace).toHaveBeenCalledWith({ query: { tab: 'extensions' } })

    flush.mockClear()
    router.replace.mockClear()
    settingsTabCallback?.('missing-tab')
    expect(flush).not.toHaveBeenCalled()
    expect(router.replace).not.toHaveBeenCalled()
    expect(nav.activeTab.value).toBe('extensions')

    nav.dispose()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })
})
