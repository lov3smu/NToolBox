// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, reactive, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import AppAutocomplete from '@/components/base/AppAutocomplete/AppAutocomplete.vue'
import AppColorPicker from '@/components/base/AppColorPicker/AppColorPicker.vue'
import AppDateTimePicker from '@/components/base/AppDateTimePicker/AppDateTimePicker.vue'
import { useSearchQuery } from '@/components/business/SearchModal/useSearchQuery'
import { useChatContextPanel } from '@/views/chat/composables/useChatContextPanel'
import { createLayout } from '@/views/database/useLayout'
import { createSidebar } from '@/views/database/useSidebar'
import { createTabPersistence } from '@/views/database/useTabs/tabPersistence'
import { useTableColumns } from '@/views/database/table/useTableColumns'
import { useQueryTabActions } from '@/views/database/query/useQueryTabActions'
import { useResultGridColumns } from '@/views/database/query/useResultGridColumns'
import { useUpdateCenterStore } from '@/stores/updates'
import { createDeferred, createIpcSubscriptionTracker, createListenerTracker } from './helpers/lifecycleTracker'

const api = vi.hoisted(() => ({
  cancelUpdateDownload: vi.fn(),
  chatSearchMessages: vi.fn(),
  checkForUpdates: vi.fn(),
  clipboardWriteSensitive: vi.fn(),
  dbQueryDatabases: vi.fn(),
  dbQueryObjects: vi.fn(),
  dbQueryTables: vi.fn(),
  downloadUpdate: vi.fn(),
  getPackageInfo: vi.fn(),
  getUpdateReleases: vi.fn(),
  installUpdate: vi.fn(),
  onUpdateState: vi.fn(),
  openExternal: vi.fn(),
  platform: 'web',
  skipUpdateVersion: vi.fn(),
  workOutputsSearch: vi.fn()
}))

vi.mock('@/ipc', () => api)
vi.mock('@/composables', () => ({ sendResourceTo: vi.fn() }))

const activeEntries: Array<{ wrapper: any; unmount: () => void }> = []
let listeners: ReturnType<typeof createListenerTracker>

function mountSetup(setup: () => any, options: Record<string, any> = {}) {
  let result: any
  const wrapper = mount(
    defineComponent({
      setup() {
        result = setup()
        return () => h('div')
      }
    }),
    options
  )
  const entry = {
    result,
    wrapper,
    unmount: () => {
      const index = activeEntries.indexOf(entry)
      if (index >= 0) activeEntries.splice(index, 1)
      wrapper.unmount()
    }
  }
  activeEntries.push(entry)
  return entry
}

function mountPicker(component: any, props: Record<string, any>) {
  const wrapper: any = mount(component, { props, attachTo: document.body })
  const entry = {
    wrapper,
    unmount: () => {
      const index = activeEntries.indexOf(entry)
      if (index >= 0) activeEntries.splice(index, 1)
      wrapper.unmount()
    }
  }
  activeEntries.push(entry)
  return entry
}

describe('renderer lifecycle stress', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    document.body.innerHTML = ''
    document.body.removeAttribute('style')
    document.body.className = ''
    api.chatSearchMessages.mockResolvedValue({ items: [] })
    api.workOutputsSearch.mockResolvedValue({ items: [] })
    api.getPackageInfo.mockResolvedValue({ name: 'NToolBox', version: '1.0.0' })
    api.getUpdateReleases.mockResolvedValue({ success: true, releases: [] })
    api.onUpdateState.mockReturnValue(vi.fn())
    api.dbQueryDatabases.mockResolvedValue({ success: true, databases: [] })
    api.dbQueryObjects.mockResolvedValue({ success: true, items: [] })
    api.dbQueryTables.mockResolvedValue({ success: true, details: [] })
    listeners = createListenerTracker()
    listeners.install()
  })

  afterEach(() => {
    for (const entry of [...activeEntries]) entry.unmount()
    activeEntries.length = 0
    vi.useRealTimers()
    document.body.innerHTML = ''
    listeners.restore()
  })

  describe('GAP-03 popup listeners after nextTick open race', () => {
    const openCases = [
      {
        name: 'AppAutocomplete',
        mount: () => mountPicker(AppAutocomplete, { modelValue: '', options: ['INT', 'VARCHAR'] }),
        open: (wrapper: any) => wrapper.find('input').trigger('focus')
      },
      {
        name: 'AppColorPicker',
        mount: () => mountPicker(AppColorPicker, { modelValue: '#123456' }),
        open: (wrapper: any) => wrapper.find('button').trigger('click')
      },
      {
        name: 'AppDateTimePicker',
        mount: () => mountPicker(AppDateTimePicker, { modelValue: '2026-01-02' }),
        open: (wrapper: any) => wrapper.find('[role="button"]').trigger('click')
      }
    ]

    for (const openCase of openCases) {
      it(`does not leave window listeners when ${openCase.name} unmounts before the open tick`, async () => {
        const baseline = listeners.snapshot()
        const entry = openCase.mount()
        const pending = openCase.open(entry.wrapper)
        entry.unmount()
        await pending
        await nextTick()
        await flushPromises()
        expect(listeners.snapshot()).toEqual(baseline)
      })
    }

    it('returns listeners to baseline across 50 mount/open/unmount cycles for each base picker', async () => {
      const baseline = listeners.snapshot()
      for (const openCase of openCases) {
        for (let cycle = 0; cycle < 50; cycle += 1) {
          const entry = openCase.mount()
          await openCase.open(entry.wrapper)
          await nextTick()
          entry.unmount()
          expect(listeners.snapshot(), `${openCase.name} cycle ${cycle}`).toEqual(baseline)
        }
      }
    })
  })

  describe('GAP-04 drag listener cleanup on unmount', () => {
    it('releases context panel resize listeners on unmount', () => {
      const baseline = listeners.snapshot()
      const entry = mountSetup(() =>
        useChatContextPanel({
          currentSession: ref(null),
          sessions: ref([]),
          contextPanelOpen: ref(false),
          persistViewState: vi.fn(),
          showError: vi.fn()
        })
      )
      entry.result.startContextResize({ button: 0, preventDefault: vi.fn(), clientX: 300 })
      expect(listeners.snapshot().document - baseline.document).toBe(2)
      entry.unmount()
      expect(listeners.snapshot()).toEqual(baseline)
      expect(entry.result.isResizingContext.value).toBe(false)
      expect(document.body.style.cursor).toBe('')
      expect(document.body.style.userSelect).toBe('')
    })

    it('releases database sidebar and info panel drag listeners on unmount', () => {
      const baseline = listeners.snapshot()
      const state = {
        infoPanelWidth: ref(240),
        layoutMode: ref('two'),
        isResizingInfoPanel: ref(false),
        isResizingSidebar: ref(false),
        limitSettingsDialog: ref({ show: false, tabId: null }),
        sidebarWidth: ref(240)
      }
      const entry = mountSetup(() => createLayout(state))
      entry.result.startSidebarResize()
      entry.result.startInfoPanelResize()
      expect(listeners.snapshot().document - baseline.document).toBe(4)
      entry.unmount()
      expect(listeners.snapshot()).toEqual(baseline)
      expect(state.isResizingSidebar.value).toBe(false)
      expect(state.isResizingInfoPanel.value).toBe(false)
      expect(document.body.style.cursor).toBe('')
      expect(document.body.style.userSelect).toBe('')
    })

    it('releases table column drag listeners on unmount', () => {
      const baseline = listeners.snapshot()
      const database = {
        resetColumnWidths: vi.fn(),
        setColumnWidth: vi.fn(),
        setFrozenColumnCount: vi.fn(),
        showAllColumns: vi.fn(),
        toggleColumnVisibility: vi.fn()
      }
      const tab = reactive({
        id: 'table-1',
        fieldOrder: ['id'],
        hiddenFields: [],
        fieldWidths: {},
        frozenCount: 0,
        queryResult: { fields: [{ name: 'id' }] },
        columns: []
      })
      const entry = mountSetup(() => useTableColumns({ tab }), { global: { provide: { database } } })
      entry.result.startColumnResize(
        { clientX: 100, currentTarget: { closest: () => ({ offsetWidth: 150 }) } },
        tab,
        'id'
      )
      expect(listeners.snapshot().window - baseline.window).toBe(2)
      entry.unmount()
      expect(listeners.snapshot()).toEqual(baseline)
    })

    it('releases query tab resize listeners and body state on unmount', () => {
      const baseline = listeners.snapshot()
      const connections = ref([{ name: 'local', engine: 'mysql' }])
      const database = {
        beginTransactionForTab: vi.fn(),
        clearQueryForTab: vi.fn(),
        commitTransactionForTab: vi.fn(),
        connections,
        executeQueryForTab: vi.fn(),
        explainQueryForTab: vi.fn(),
        formatCellValue: vi.fn(),
        formatSqlForTab: vi.fn(),
        compressSqlForTab: vi.fn(),
        getResultCellValue: vi.fn(),
        getTabDatabases: vi.fn(() => []),
        getTabPlaceholder: vi.fn(),
        getTabSchema: vi.fn(),
        getTabTables: vi.fn(),
        loadTabSchema: vi.fn(),
        onTabConnectionChange: vi.fn(),
        onTabDatabaseChange: vi.fn(),
        openAiDialog: vi.fn(),
        openExportDialog: vi.fn(),
        openHistoryDialog: vi.fn(),
        openResultCompare: vi.fn(),
        querySnippets: ref([]),
        resultColumnMeta: vi.fn(() => null),
        rollbackTransactionForTab: vi.fn(),
        saveSnippetFromTab: vi.fn(),
        showMessage: vi.fn(),
        stopQueryForTab: vi.fn(),
        switchResultTab: vi.fn()
      }
      const tab = reactive({ id: 'query-1', connectionName: '', database: '' })
      const entry = mountSetup(() => useQueryTabActions({ tab }), { global: { provide: { database } } })
      entry.result.startQueryResize(
        {
          button: 0,
          clientY: 100,
          preventDefault: vi.fn(),
          currentTarget: {
            parentElement: { getBoundingClientRect: () => ({ height: 400 }) },
            previousElementSibling: { getBoundingClientRect: () => ({ height: 200 }) }
          }
        },
        tab
      )
      expect(listeners.snapshot().window - baseline.window).toBe(3)
      expect(entry.result.resizingTabId.value).toBe('query-1')
      expect(document.body.classList.contains('db-resizing-query')).toBe(true)

      entry.unmount()
      expect(listeners.snapshot()).toEqual(baseline)
      expect(entry.result.resizingTabId.value).toBeNull()
      expect(document.body.classList.contains('db-resizing-query')).toBe(false)
    })

    it('releases result grid column drag listeners on unmount', () => {
      const baseline = listeners.snapshot()
      const tab = reactive({
        connectionName: 'local',
        database: 'demo',
        queryResult: { fields: [{ name: 'id' }] }
      })
      const grid = {
        visibleFields: ref([{ name: 'id' }]),
        hiddenColumns: ref(new Set<string>()),
        selection: ref(null)
      }
      const entry = mountSetup(() => useResultGridColumns({ tab }, grid))
      entry.result.startColumnResize(
        { button: 0, clientX: 100, currentTarget: { closest: () => ({ offsetWidth: 120 }) } },
        'id'
      )
      expect(listeners.snapshot().window - baseline.window).toBe(3)
      expect(document.body.classList.contains('db-resizing-query')).toBe(true)

      entry.unmount()
      expect(listeners.snapshot()).toEqual(baseline)
      expect(document.body.classList.contains('db-resizing-query')).toBe(false)
    })
  })

  describe('GAP-05 debounce timers', () => {
    it('clears SearchModal message and output debounces on unmount', async () => {
      vi.useFakeTimers()
      const entry = mountSetup(() => useSearchQuery({ searchInput: ref(null), close: vi.fn() }))
      entry.result.scheduleMessageSearch('abc')
      entry.result.scheduleOutputSearch('abc')
      expect(vi.getTimerCount()).toBe(2)

      entry.unmount()
      expect(vi.getTimerCount()).toBe(0)
      vi.advanceTimersByTime(300)
      await Promise.resolve()
      expect(api.chatSearchMessages).not.toHaveBeenCalled()
      expect(api.workOutputsSearch).not.toHaveBeenCalled()
    })

    it('ignores an in-flight SearchModal result after unmount', async () => {
      vi.useFakeTimers()
      const result = createDeferred<any>()
      api.chatSearchMessages.mockReturnValue(result.promise)
      const entry = mountSetup(() => useSearchQuery({ searchInput: ref(null), close: vi.fn() }))
      entry.result.scheduleMessageSearch('abc')
      vi.advanceTimersByTime(250)
      await Promise.resolve()
      expect(api.chatSearchMessages).toHaveBeenCalledTimes(1)

      entry.unmount()
      result.resolve({ items: [{ id: 'm1' }] })
      await Promise.resolve()
      await Promise.resolve()
      expect(entry.result.messageResults.value).toEqual([])
    })

    it('flushes and clears the database sidebar workspace debounce on unmount', async () => {
      vi.useFakeTimers()
      const setItem = vi.spyOn(Storage.prototype, 'setItem')
      const state = {
        connectionDatabases: ref({}),
        connections: ref([]),
        contextMenu: ref({}),
        databaseObjectsMap: ref({}),
        dragOverGroup: ref(null),
        draggingConnection: ref(null),
        expandedConnections: ref([]),
        expandedDatabases: ref([]),
        expandedGroups: ref([]),
        expandedObjectCategories: ref([]),
        groups: ref([]),
        objectCategoryLoading: ref({}),
        openedDatabases: ref([]),
        selectedCategory: ref(null),
        selectedConnection: ref(null),
        selectedDatabase: ref(''),
        selectedInfoType: ref(''),
        selectedObject: ref(null)
      }
      const sidebarApi: any = new Proxy(
        { showMessage: vi.fn() },
        {
          get(target: any, key: string) {
            if (!(key in target)) target[key] = vi.fn()
            return target[key]
          }
        }
      )
      const entry = mountSetup(() => createSidebar(state, sidebarApi))
      state.selectedDatabase.value = 'demo'
      await nextTick()
      expect(vi.getTimerCount()).toBe(1)

      entry.unmount()
      expect(vi.getTimerCount()).toBe(0)
      expect(localStorage.getItem('ntoolbox-db-workspace')).toContain('"selectedDatabase":"demo"')
      const writes = setItem.mock.calls.length
      vi.advanceTimersByTime(500)
      await Promise.resolve()
      expect(setItem).toHaveBeenCalledTimes(writes)
      setItem.mockRestore()
    })

    it('flushes and clears the database tab persistence debounce on unmount', async () => {
      vi.useFakeTimers()
      const setItem = vi.spyOn(Storage.prototype, 'setItem')
      const tabs = ref<any[]>([])
      const activeTabId = ref('')
      const entry = mountSetup(() =>
        createTabPersistence({
          activeTabId,
          api: { executeTableQuery: vi.fn() },
          connections: ref([]),
          defaultPageSize: ref(50),
          tabs
        })
      )
      tabs.value.push({
        id: 'query-1',
        type: 'query',
        closable: true,
        connectionName: 'local',
        database: 'demo',
        sqlQuery: 'select 1',
        name: 'Query 1'
      })
      await nextTick()
      expect(vi.getTimerCount()).toBe(1)

      entry.unmount()
      expect(vi.getTimerCount()).toBe(0)
      expect(localStorage.getItem('ntoolbox-db-tabs')).toContain('query-1')
      const writes = setItem.mock.calls.length
      vi.advanceTimersByTime(500)
      await Promise.resolve()
      expect(setItem).toHaveBeenCalledTimes(writes)
      setItem.mockRestore()
    })
  })

  describe('GAP-06 update center store subscription', () => {
    it('releases the onUpdateState subscription on store dispose and can subscribe again', () => {
      const subscriptions = createIpcSubscriptionTracker()
      api.onUpdateState.mockImplementation(subscriptions.handler('onUpdateState'))

      for (let cycle = 0; cycle < 50; cycle += 1) {
        const pinia = createPinia()
        const store = useUpdateCenterStore(pinia)
        store.initialize()
        store.initialize()
        expect(subscriptions.active('onUpdateState')).toBe(1)
        store.$dispose()
        expect(subscriptions.active('onUpdateState')).toBe(0)
      }
      expect(subscriptions.counts('onUpdateState')).toEqual({ subscribed: 50, unsubscribed: 50 })
    })
  })
})
