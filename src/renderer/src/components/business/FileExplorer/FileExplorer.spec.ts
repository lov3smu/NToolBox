// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import FileExplorer from './FileExplorer.vue'

vi.mock('./useFileExplorer', async () => {
  const { ref, reactive } = await import('vue')
  const base = {
    root: ref(''),
    emptyTitleText: ref('No files'),
    emptyDescriptionText: ref('Nothing here'),
    unsetDescriptionText: ref('Choose a directory'),
    currentPath: ref(''),
    directories: ref([]),
    files: ref([]),
    loading: ref(false),
    error: ref(''),
    viewMode: ref('list'),
    searchQuery: ref(''),
    searchResults: ref([]),
    searching: ref(false),
    searchError: ref(''),
    searchTruncated: ref(false),
    isSearchMode: ref(false),
    SORT_OPTIONS: [],
    activeSortLabel: ref('Name'),
    pathParts: ref([]),
    displayedItems: ref([]),
    isAtRoot: ref(true),
    isDirectoryNotExist: ref(false),
    compactMode: ref(false),
    sortMenu: reactive({ show: false }),
    contextMenu: reactive({ visible: false }),
    properties: reactive({ visible: false }),
    sendMenu: reactive({ visible: false }),
    sendResource: ref(null)
  }
  return {
    useFileExplorer: () =>
      new Proxy(base, {
        get(target, key) {
          if (key in target) return target[key]
          target[key] = vi.fn()
          return target[key]
        }
      })
  }
})

describe('FileExplorer', () => {
  it('renders the empty state shell', () => {
    const wrapper = mount(FileExplorer, {
      global: {
        directives: { 'clamp-viewport': {} },
        stubs: { SendToMenu: true, FilePropertiesDialog: true }
      }
    })
    expect(wrapper.find('.file-explorer').exists()).toBe(true)
    expect(wrapper.text()).toContain('文件目录未设置')
    expect(wrapper.text()).toContain('Choose a directory')
  })
})
