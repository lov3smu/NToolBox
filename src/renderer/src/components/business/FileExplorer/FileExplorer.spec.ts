// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import FileExplorer from './FileExplorer.vue'

const mockExplorerState = vi.hoisted(() => ({
  root: '',
  files: [] as any[],
  directories: [] as any[],
  searchResults: [] as any[],
  displayedItems: [] as any[],
  viewMode: 'list',
  compactMode: false,
  isSearchMode: false
}))

const mockExplorerFns = vi.hoisted(() => ({
  handleItemClick: vi.fn(),
  showContextMenu: vi.fn(),
  onItemDragStart: vi.fn()
}))

vi.mock('./useFileExplorer', async () => {
  const { ref, reactive } = await import('vue')
  return {
    useFileExplorer: () => {
      const base = {
        root: ref(mockExplorerState.root),
        emptyTitleText: ref('No files'),
        emptyDescriptionText: ref('Nothing here'),
        unsetDescriptionText: ref('Choose a directory'),
        currentPath: ref(''),
        directories: ref(mockExplorerState.directories),
        files: ref(mockExplorerState.files),
        loading: ref(false),
        error: ref(''),
        viewMode: ref(mockExplorerState.viewMode),
        searchQuery: ref(''),
        searchResults: ref(mockExplorerState.searchResults),
        searching: ref(false),
        searchError: ref(''),
        searchTruncated: ref(false),
        isSearchMode: ref(mockExplorerState.isSearchMode),
        SORT_OPTIONS: [],
        activeSortLabel: ref('Name'),
        pathParts: ref([]),
        displayedItems: ref(mockExplorerState.displayedItems),
        isAtRoot: ref(true),
        isDirectoryNotExist: ref(false),
        compactMode: ref(mockExplorerState.compactMode),
        handleItemClick: mockExplorerFns.handleItemClick,
        showContextMenu: mockExplorerFns.showContextMenu,
        onItemDragStart: mockExplorerFns.onItemDragStart,
        sortMenu: reactive({ show: false }),
        contextMenu: reactive({ visible: false }),
        properties: reactive({ visible: false }),
        sendMenu: reactive({ visible: false }),
        sendResource: ref(null)
      }
      return new Proxy(base, {
        get(target, key) {
          if (key in target) return target[key]
          target[key] = vi.fn()
          return target[key]
        }
      })
    }
  }
})

function makeItems(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    name: `file-${index}.txt`,
    path: `/tmp/file-${index}.txt`,
    isDirectory: false,
    size: index,
    created: 0,
    relativePath: `file-${index}.txt`
  }))
}

function mountExplorer() {
  return mount(FileExplorer, {
    global: {
      directives: { 'clamp-viewport': {} },
      stubs: { SendToMenu: true, FilePropertiesDialog: true }
    }
  })
}

describe('FileExplorer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockExplorerState.root = ''
    mockExplorerState.files = []
    mockExplorerState.directories = []
    mockExplorerState.searchResults = []
    mockExplorerState.displayedItems = []
    mockExplorerState.viewMode = 'list'
    mockExplorerState.compactMode = false
    mockExplorerState.isSearchMode = false
  })

  it('renders the empty state shell', () => {
    const wrapper = mountExplorer()
    expect(wrapper.find('.file-explorer').exists()).toBe(true)
    expect(wrapper.text()).toContain('文件目录未设置')
    expect(wrapper.text()).toContain('Choose a directory')
  })

  it('renders every item below the virtualization threshold', async () => {
    const items = makeItems(3)
    mockExplorerState.root = '/tmp'
    mockExplorerState.files = items
    mockExplorerState.displayedItems = items
    const wrapper = mountExplorer()
    await nextTick()
    expect(wrapper.find('.file-list').classes()).not.toContain('virtualized')
    expect(wrapper.findAll('.file-item')).toHaveLength(3)
  })

  it('renders a bounded window for large directories', async () => {
    const items = makeItems(1000)
    mockExplorerState.root = '/tmp'
    mockExplorerState.files = items
    mockExplorerState.displayedItems = items
    const wrapper = mountExplorer()
    await nextTick()
    expect(wrapper.find('.file-list').classes()).toContain('virtualized')
    expect(wrapper.find('.file-list').attributes('data-total-items')).toBe('1000')
    expect(wrapper.findAll('.file-item').length).toBeGreaterThan(0)
    expect(wrapper.findAll('.file-item').length).toBeLessThan(200)
    expect(wrapper.findAll('.file-item')[0].text()).toContain('file-0.txt')
  })

  it('updates the rendered window when the scroller moves', async () => {
    const items = makeItems(1000)
    mockExplorerState.root = '/tmp'
    mockExplorerState.files = items
    mockExplorerState.displayedItems = items
    const wrapper = mountExplorer()
    await nextTick()
    const initialFirst = wrapper.findAll('.file-item')[0].text()
    const scrollEl = wrapper.find('.fx-scroll').element as HTMLElement
    Object.defineProperty(scrollEl, 'scrollTop', { configurable: true, writable: true, value: 20000 })
    await wrapper.find('.fx-scroll').trigger('scroll')
    await nextTick()
    expect(wrapper.findAll('.file-item')[0].text()).not.toBe(initialFirst)
  })

  it('keeps item handlers wired for virtualized rows', async () => {
    const items = makeItems(1000)
    mockExplorerState.root = '/tmp'
    mockExplorerState.files = items
    mockExplorerState.displayedItems = items
    const wrapper = mountExplorer()
    await nextTick()
    const first = wrapper.findAll('.file-item')[0]

    await first.trigger('click')
    expect(mockExplorerFns.handleItemClick).toHaveBeenCalledTimes(1)
    expect(mockExplorerFns.handleItemClick.mock.calls[0][0]).toMatchObject({ path: '/tmp/file-0.txt' })

    await first.trigger('contextmenu')
    expect(mockExplorerFns.showContextMenu).toHaveBeenCalledTimes(1)

    await first.trigger('dragstart')
    expect(mockExplorerFns.onItemDragStart).toHaveBeenCalledTimes(1)

    await first.trigger('keydown', { key: 'Enter' })
    expect(mockExplorerFns.handleItemClick).toHaveBeenCalledTimes(2)
  })

  it('virtualizes the grid view as well', async () => {
    mockExplorerState.root = '/tmp'
    mockExplorerState.viewMode = 'grid'
    mockExplorerState.files = makeItems(1000)
    mockExplorerState.displayedItems = mockExplorerState.files
    const wrapper = mountExplorer()
    await nextTick()
    expect(wrapper.find('.virtual-window').classes()).toContain('grid')
    expect(wrapper.find('.file-list').classes()).toContain('virtualized')
    expect(wrapper.findAll('.file-item').length).toBeLessThan(200)
  })

  it('keeps bounded search results on the full-render path', async () => {
    const items = makeItems(500)
    mockExplorerState.root = '/tmp'
    mockExplorerState.isSearchMode = true
    mockExplorerState.searchResults = items
    mockExplorerState.displayedItems = items
    const wrapper = mountExplorer()
    await nextTick()
    expect(wrapper.find('.file-list').classes()).not.toContain('virtualized')
    expect(wrapper.findAll('.file-item')).toHaveLength(500)
  })
})
