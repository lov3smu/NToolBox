import { computed, onUnmounted, ref, watch } from 'vue'
import { useToast } from '@/composables'
import { openFile, openSettings, readDirectory, searchDirectory } from '@/ipc'
import { joinPath } from '@/utils/path'
import { t } from '@/i18n'
import { formatBytes } from '@shared/format'

const SORT_OPTIONS = Object.freeze([
  {
    field: 'time',
    order: 'desc',
    get label() {
      return t('时间（新→旧）')
    }
  },
  {
    field: 'time',
    order: 'asc',
    get label() {
      return t('时间（旧→新）')
    }
  },
  {
    field: 'name',
    order: 'asc',
    get label() {
      return t('名称（A→Z）')
    }
  },
  {
    field: 'name',
    order: 'desc',
    get label() {
      return t('名称（Z→A）')
    }
  },
  {
    field: 'size',
    order: 'desc',
    get label() {
      return t('大小（大→小）')
    }
  },
  {
    field: 'size',
    order: 'asc',
    get label() {
      return t('大小（小→大）')
    }
  }
])

// 目录浏览、排序与当前目录搜索（文件管理器的“树导航”状态）
export function useExplorerListing(props) {
  const { showError } = useToast()

  const root = computed(() => (props.rootPath || '').trim())
  const emptyTitleText = computed(() => props.emptyTitle || t('该目录暂无文件'))
  const emptyDescriptionText = computed(
    () => props.emptyDescription || t('把文件放入当前目录后，即可在这里查看和管理。')
  )
  const unsetDescriptionText = computed(() => props.unsetDescription || t('请先配置脚本根目录。'))

  const currentPath = ref('')
  const directories = ref<any[]>([])
  const files = ref<any[]>([])
  const loading = ref(false)
  const error = ref('')
  const viewMode = ref('list')
  const sortField = ref('time')
  const sortOrder = ref('desc')
  const searchQuery = ref('')
  const searchResults = ref<any[]>([])
  const searching = ref(false)
  const searchError = ref('')
  const searchTruncated = ref(false)
  const isSearchMode = computed(() => searchQuery.value.trim().length > 0)

  const activeSortLabel = computed(() => {
    const active = SORT_OPTIONS.find((option) => isActiveSort(option))
    return t(active ? active.label : SORT_OPTIONS[0].label)
  })

  const pathParts = computed(() => {
    if (!currentPath.value || !root.value) return []
    const relative = currentPath.value.replace(root.value, '').replace(/^[\\/]/, '')
    return relative ? relative.split(/[\\/]/).filter(Boolean) : []
  })

  const nameCollator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })

  const sourceDirectories = computed(() =>
    isSearchMode.value ? searchResults.value.filter((item) => item.isDirectory) : directories.value
  )

  const sourceFiles = computed(() =>
    isSearchMode.value ? searchResults.value.filter((item) => !item.isDirectory) : files.value
  )

  const displayedItems = computed(() => [...sortItems(sourceDirectories.value), ...sortItems(sourceFiles.value)])

  const isAtRoot = computed(() => {
    if (!currentPath.value || !root.value) return true
    const normalizePath = (p) => p.replace(/[\\/]+$/, '').toLowerCase()
    return normalizePath(currentPath.value) === normalizePath(root.value)
  })

  const isDirectoryNotExist = computed(() => {
    return (
      error.value &&
      (error.value.includes('ENOENT') || error.value.includes('no such file') || error.value.includes(t('目录不存在')))
    )
  })

  function compareItems(a, b) {
    if (sortField.value === 'name') return nameCollator.compare(a.name, b.name)
    if (sortField.value === 'size') return (a.size || 0) - (b.size || 0)
    return (a.created || 0) - (b.created || 0)
  }

  function sortItems(items) {
    const direction = sortOrder.value === 'desc' ? -1 : 1
    return [...items].sort((a, b) => {
      const primary = compareItems(a, b) * direction
      return primary !== 0 ? primary : nameCollator.compare(a.name, b.name)
    })
  }

  let sizeToken = 0

  async function loadDirectory(dirPath) {
    loading.value = true
    error.value = ''
    const token = ++sizeToken

    try {
      const result = await readDirectory(dirPath, {
        withDirectorySize: sortField.value === 'size',
        scope: props.rootScope === 'file-manager' ? 'file-manager' : 'sql'
      })
      if (result.success) {
        directories.value = result.directories
        files.value = result.files
        currentPath.value = dirPath
        if (sortField.value !== 'size' && directories.value.length > 0 && viewMode.value === 'list') {
          loadDirectorySizes(dirPath, token)
        }
      } else {
        error.value = result.error || t('读取目录失败')
      }
    } catch (e) {
      error.value = e.message || t('读取目录失败')
    } finally {
      loading.value = false
    }
  }

  async function loadDirectorySizes(dirPath, token) {
    try {
      const result = await readDirectory(dirPath, {
        withDirectorySize: true,
        scope: props.rootScope === 'file-manager' ? 'file-manager' : 'sql'
      })
      if (!result.success || token !== sizeToken || currentPath.value !== dirPath) return
      const sizes = new Map(result.directories.map((item) => [item.path, item.size]))
      directories.value = directories.value.map((item) =>
        item.isDirectory && sizes.has(item.path) ? { ...item, size: sizes.get(item.path) } : item
      )
    } catch {
      /* 尺寸统计失败时保留占位 */
    }
  }

  function navigateToRoot() {
    if (!root.value) return
    resetSearch()
    loadDirectory(root.value)
  }

  function navigateToPath(index) {
    const parts = pathParts.value.slice(0, index + 1)
    resetSearch()
    loadDirectory(joinPath(root.value, parts))
  }

  function goToSettings() {
    openSettings('sql-generator')
  }

  function enterDirectory(dir) {
    resetSearch()
    loadDirectory(dir.path)
  }

  async function openPath(item) {
    try {
      const result = await openFile(item.path)
      if (result && result.success === false) showError(result.error || t('打开失败'))
    } catch (e) {
      showError(e.message || t('打开失败'))
    }
  }

  function handleItemClick(item) {
    if (item.isDirectory) enterDirectory(item)
    else if (props.openFileOnClick) openPath(item)
  }

  function isActiveSort(option) {
    return option.field === sortField.value && option.order === sortOrder.value
  }

  function goToParent() {
    if (isAtRoot.value) return
    const parts = pathParts.value
    if (parts.length > 0) {
      resetSearch()
      loadDirectory(joinPath(root.value, parts.slice(0, -1)))
    }
  }

  function refresh() {
    if (!root.value) return
    if (isSearchMode.value) {
      searchToken++
      performSearch(searchToken)
      return
    }
    loadDirectory(currentPath.value || root.value)
  }

  function formatItemSize(size) {
    return size == null ? '—' : formatBytes(size)
  }

  function parentPathOf(relativePath) {
    if (!relativePath) return ''
    const index = Math.max(relativePath.lastIndexOf('/'), relativePath.lastIndexOf('\\'))
    return index > 0 ? relativePath.slice(0, index) : ''
  }

  let searchTimer = null
  let searchToken = 0

  function resetSearch() {
    searchToken++
    if (searchTimer) {
      clearTimeout(searchTimer)
      searchTimer = null
    }
    searchQuery.value = ''
    searchResults.value = []
    searching.value = false
    searchError.value = ''
    searchTruncated.value = false
  }

  function clearSearch() {
    const shouldReload = sortField.value === 'size' && currentPath.value
    resetSearch()
    if (shouldReload) loadDirectory(currentPath.value)
  }

  function onSearchInput() {
    const keyword = searchQuery.value.trim()
    searchToken++
    const token = searchToken

    if (searchTimer) {
      clearTimeout(searchTimer)
      searchTimer = null
    }

    searchError.value = ''
    searchTruncated.value = false
    searching.value = true

    if (!keyword) {
      searchResults.value = []
      searching.value = false
      return
    }

    searchTimer = setTimeout(() => {
      searchTimer = null
      if (token === searchToken) performSearch(token)
    }, 300)
  }

  async function performSearch(token) {
    if (token !== searchToken) return
    const base = currentPath.value
    const keyword = searchQuery.value.trim()
    if (!base || !keyword) return

    searching.value = true
    try {
      const result = await searchDirectory(base, keyword, {
        withDirectorySize: sortField.value === 'size',
        scope: props.rootScope === 'file-manager' ? 'file-manager' : 'sql'
      })
      if (token !== searchToken) return

      if (result.success) {
        searchResults.value = result.items
        searchTruncated.value = !!result.truncated
        searchError.value = ''
      } else {
        searchResults.value = []
        searchError.value = result.error || t('搜索失败')
      }
    } catch (e) {
      if (token !== searchToken) return
      searchResults.value = []
      searchError.value = e.message || t('搜索失败')
    } finally {
      if (token === searchToken) searching.value = false
    }
  }

  watch(sortField, (field) => {
    if (field !== 'size') return
    if (isSearchMode.value) {
      searchToken++
      performSearch(searchToken)
    } else if (currentPath.value) {
      loadDirectory(currentPath.value)
    }
  })

  watch(viewMode, (mode) => {
    if (mode !== 'list' || isSearchMode.value || !currentPath.value) return
    if (directories.value.some((item) => item.isDirectory && item.size == null)) {
      loadDirectorySizes(currentPath.value, sizeToken)
    }
  })

  onUnmounted(() => {
    if (searchTimer) clearTimeout(searchTimer)
  })

  return {
    root,
    emptyTitleText,
    emptyDescriptionText,
    unsetDescriptionText,
    currentPath,
    directories,
    files,
    loading,
    error,
    viewMode,
    sortField,
    sortOrder,
    searchQuery,
    searchResults,
    searching,
    searchError,
    searchTruncated,
    isSearchMode,
    SORT_OPTIONS,
    activeSortLabel,
    pathParts,
    sourceDirectories,
    sourceFiles,
    displayedItems,
    isAtRoot,
    isDirectoryNotExist,
    compareItems,
    sortItems,
    loadDirectory,
    loadDirectorySizes,
    navigateToRoot,
    navigateToPath,
    goToSettings,
    enterDirectory,
    openPath,
    handleItemClick,
    isActiveSort,
    goToParent,
    refresh,
    formatItemSize,
    parentPathOf,
    resetSearch,
    clearSearch,
    onSearchInput,
    performSearch
  }
}
