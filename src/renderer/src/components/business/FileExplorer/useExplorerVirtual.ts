import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'

export const VIRTUAL_MIN_ITEMS = 200
const OVERSCAN_ROWS = 3

export interface VirtualRangeOptions {
  itemCount: number
  columns: number
  rowHeight: number
  rowGap: number
  scrollTop: number
  viewportHeight: number
  overscanRows?: number
}

export interface VirtualRange {
  startRow: number
  endRow: number
  startIndex: number
  endIndex: number
  totalHeight: number
  offsetTop: number
  rowCount: number
}

export function computeGridColumnCount(containerWidth: number, minCellWidth: number, columnGap: number) {
  const width = Number.isFinite(containerWidth) && containerWidth > 0 ? containerWidth : 0
  const minWidth = Number.isFinite(minCellWidth) && minCellWidth > 0 ? minCellWidth : 1
  const gap = Number.isFinite(columnGap) && columnGap > 0 ? columnGap : 0
  return Math.max(1, Math.floor((width + gap) / (minWidth + gap)))
}

export function computeVirtualRange(options: VirtualRangeOptions): VirtualRange {
  const itemCount = Math.max(0, Math.floor(options.itemCount || 0))
  const columns = Math.max(1, Math.floor(options.columns || 1))
  const rowHeight = Math.max(1, options.rowHeight || 1)
  const rowGap = Math.max(0, options.rowGap || 0)
  const overscanRows = Math.max(0, Math.floor(options.overscanRows ?? OVERSCAN_ROWS))
  const rowCount = Math.ceil(itemCount / columns)
  if (rowCount === 0) {
    return { startRow: 0, endRow: -1, startIndex: 0, endIndex: -1, totalHeight: 0, offsetTop: 0, rowCount: 0 }
  }

  const stride = rowHeight + rowGap
  const scrollTop = Math.max(0, options.scrollTop || 0)
  const firstVisibleRow = Math.min(rowCount - 1, Math.floor(scrollTop / stride))
  const viewportHeight = Math.max(0, options.viewportHeight || 0)
  const visibleRows = Math.max(1, Math.ceil(viewportHeight / stride))
  const startRow = Math.max(0, firstVisibleRow - overscanRows)
  const endRow = Math.min(rowCount - 1, firstVisibleRow + visibleRows + overscanRows)

  return {
    startRow,
    endRow,
    startIndex: startRow * columns,
    endIndex: Math.min(itemCount - 1, (endRow + 1) * columns - 1),
    totalHeight: rowCount * rowHeight + (rowCount - 1) * rowGap,
    offsetTop: startRow * stride,
    rowCount
  }
}

function fallbackRowHeight(viewMode: string, size: string, compact: boolean) {
  if (viewMode === 'grid') return compact ? 82 : 104
  if (compact) return 26
  switch (size) {
    case 'xl':
      return 50
    case 'lg':
      return 42
    case 'sm':
      return 28
    case 'xs':
      return 24
    default:
      return 34
  }
}

interface UseExplorerVirtualOptions<T> {
  scrollRef: Ref<HTMLElement | null>
  rootRef: Ref<HTMLElement | null>
  items: () => readonly T[]
  viewMode: () => string
  compactMode: () => boolean
  isSearchMode: () => boolean
  size: () => string
}

function parsePixels(value: string, fallback: number) {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

export function useExplorerVirtual<T>(options: UseExplorerVirtualOptions<T>) {
  const viewportHeight = ref(0)
  const viewportWidth = ref(0)
  const scrollTop = ref(0)
  const rowGap = ref(0)
  const minCellWidth = ref(0)
  const measuredRowHeight = ref(0)
  let resizeObserver: ResizeObserver | null = null

  const isVirtualized = computed(() => {
    // Directory search results are bounded by the main process and can contain variable-height rows.
    return !options.isSearchMode() && options.items().length > VIRTUAL_MIN_ITEMS
  })

  const columns = computed(() =>
    options.viewMode() === 'grid' ? computeGridColumnCount(viewportWidth.value, minCellWidth.value, rowGap.value) : 1
  )

  const fallbackHeight = computed(() => fallbackRowHeight(options.viewMode(), options.size(), options.compactMode()))
  const rowHeight = computed(() => measuredRowHeight.value || fallbackHeight.value)
  const range = computed(() =>
    computeVirtualRange({
      itemCount: options.items().length,
      columns: columns.value,
      rowHeight: rowHeight.value,
      rowGap: rowGap.value,
      scrollTop: scrollTop.value,
      viewportHeight: viewportHeight.value
    })
  )

  const visibleItems = computed<readonly T[]>(() => {
    const items = options.items()
    if (!isVirtualized.value) return items
    return items.slice(range.value.startIndex, range.value.endIndex + 1)
  })

  function syncLayout() {
    const scrollEl = options.scrollRef.value
    const rootEl = options.rootRef.value
    if (!scrollEl || !rootEl) return

    const listEl = rootEl.querySelector<HTMLElement>('.file-list')
    const styles = getComputedStyle(rootEl)
    const viewMode = options.viewMode()
    const compact = options.compactMode()

    viewportHeight.value = scrollEl.clientHeight
    viewportWidth.value = listEl?.clientWidth || scrollEl.clientWidth
    scrollTop.value = scrollEl.scrollTop
    rowGap.value = parsePixels(
      styles.getPropertyValue(viewMode === 'grid' ? '--fx-grid-gap' : '--fx-list-gap'),
      viewMode === 'grid' ? (compact ? 8 : 10) : compact ? 0 : 2
    )
    minCellWidth.value = parsePixels(
      styles.getPropertyValue(compact ? '--fx-compact-grid-min' : '--fx-grid-min'),
      compact ? 100 : 150
    )

    if (!isVirtualized.value) return
    const itemEl = listEl?.querySelector<HTMLElement>('.virtual-window .file-item')
    const height = itemEl?.getBoundingClientRect().height || 0
    if (height > 0) measuredRowHeight.value = height
  }

  function onScroll() {
    const scrollEl = options.scrollRef.value
    if (scrollEl) scrollTop.value = scrollEl.scrollTop
  }

  watch(
    () => `${options.viewMode()}|${options.compactMode()}|${options.size()}|${options.isSearchMode()}`,
    () => {
      measuredRowHeight.value = 0
      syncLayout()
    },
    { flush: 'post' }
  )

  watch([() => options.items().length, isVirtualized], () => syncLayout(), { flush: 'post' })

  onMounted(() => {
    void nextTick(syncLayout)
    const scrollEl = options.scrollRef.value
    const Observer = globalThis.ResizeObserver
    if (!scrollEl || !Observer) return
    resizeObserver = new Observer(() => syncLayout())
    resizeObserver.observe(scrollEl)
  })

  onBeforeUnmount(() => {
    resizeObserver?.disconnect()
    resizeObserver = null
  })

  return {
    isVirtualized,
    visibleItems,
    virtualSpaceStyle: computed(() => (isVirtualized.value ? { height: `${range.value.totalHeight}px` } : undefined)),
    virtualWindowStyle: computed(() => {
      if (!isVirtualized.value) return undefined
      const style: Record<string, string> = { transform: `translateY(${range.value.offsetTop}px)` }
      if (options.viewMode() === 'grid') {
        style.gridTemplateColumns = `repeat(${columns.value}, minmax(0, 1fr))`
      }
      return style
    }),
    onScroll
  }
}
