import { onMounted, onUnmounted, watch } from 'vue'
import { useExplorerListing } from './useExplorerListing'
import { useExplorerActions } from './useExplorerActions'
import { useExplorerToolbar } from './useExplorerToolbar'

// 文件管理器总装配：目录浏览 + 文件操作 + 工具栏，并保留原有对外 API（refresh）
export function useFileExplorer(props) {
  const listing = useExplorerListing(props)
  const toolbar = useExplorerToolbar({ sortField: listing.sortField, sortOrder: listing.sortOrder })
  const actions = useExplorerActions({ openPath: listing.openPath })

  const { root, resetSearch, loadDirectory, currentPath, directories, files, error } = listing
  const { contextMenu, properties, hideContextMenu } = actions
  const { sortMenu } = toolbar

  function handleClickOutside() {
    if (contextMenu.value.show) hideContextMenu()
    if (sortMenu.value.show) sortMenu.value.show = false
  }

  function handleKeydown(event) {
    if (event.key !== 'Escape') return
    sortMenu.value.show = false
    hideContextMenu()
  }

  watch(
    root,
    (value) => {
      resetSearch()
      contextMenu.value.show = false
      properties.value.show = false
      if (value) {
        loadDirectory(value)
      } else {
        currentPath.value = ''
        directories.value = []
        files.value = []
        error.value = ''
      }
    },
    { immediate: true }
  )

  onMounted(() => {
    document.addEventListener('click', handleClickOutside)
    document.addEventListener('keydown', handleKeydown)
  })

  onUnmounted(() => {
    document.removeEventListener('click', handleClickOutside)
    document.removeEventListener('keydown', handleKeydown)
  })

  return {
    root,
    emptyTitleText: listing.emptyTitleText,
    emptyDescriptionText: listing.emptyDescriptionText,
    unsetDescriptionText: listing.unsetDescriptionText,
    currentPath: listing.currentPath,
    directories: listing.directories,
    files: listing.files,
    loading: listing.loading,
    error: listing.error,
    viewMode: listing.viewMode,
    sortField: listing.sortField,
    sortOrder: listing.sortOrder,
    searchQuery: listing.searchQuery,
    searchResults: listing.searchResults,
    searching: listing.searching,
    searchError: listing.searchError,
    searchTruncated: listing.searchTruncated,
    isSearchMode: listing.isSearchMode,
    SORT_OPTIONS: listing.SORT_OPTIONS,
    activeSortLabel: listing.activeSortLabel,
    pathParts: listing.pathParts,
    sourceDirectories: listing.sourceDirectories,
    sourceFiles: listing.sourceFiles,
    displayedItems: listing.displayedItems,
    isAtRoot: listing.isAtRoot,
    isDirectoryNotExist: listing.isDirectoryNotExist,
    compareItems: listing.compareItems,
    sortItems: listing.sortItems,
    loadDirectory: listing.loadDirectory,
    loadDirectorySizes: listing.loadDirectorySizes,
    navigateToRoot: listing.navigateToRoot,
    navigateToPath: listing.navigateToPath,
    goToSettings: listing.goToSettings,
    enterDirectory: listing.enterDirectory,
    openPath: listing.openPath,
    handleItemClick: listing.handleItemClick,
    isActiveSort: listing.isActiveSort,
    goToParent: listing.goToParent,
    refresh: listing.refresh,
    formatItemSize: listing.formatItemSize,
    parentPathOf: listing.parentPathOf,
    resetSearch: listing.resetSearch,
    clearSearch: listing.clearSearch,
    onSearchInput: listing.onSearchInput,
    performSearch: listing.performSearch,
    contextMenu: actions.contextMenu,
    properties: actions.properties,
    sendMenu: actions.sendMenu,
    sendResource: actions.sendResource,
    canSendContextItem: actions.canSendContextItem,
    showContextMenu: actions.showContextMenu,
    hideContextMenu: actions.hideContextMenu,
    sendContextItem: actions.sendContextItem,
    onSendDone: actions.onSendDone,
    openItem: actions.openItem,
    parentDirectoryPath: actions.parentDirectoryPath,
    openContainingDirectory: actions.openContainingDirectory,
    copyFilePath: actions.copyFilePath,
    copyDirectoryName: actions.copyDirectoryName,
    copyDirectoryFiles: actions.copyDirectoryFiles,
    copyAllFilesPath: actions.copyAllFilesPath,
    showProperties: actions.showProperties,
    closeProperties: actions.closeProperties,
    sortMenu: toolbar.sortMenu,
    compactMode: toolbar.compactMode,
    toggleSortMenu: toolbar.toggleSortMenu,
    selectSort: toolbar.selectSort,
    onItemDragStart: toolbar.onItemDragStart,
    handleClickOutside,
    handleKeydown
  }
}
