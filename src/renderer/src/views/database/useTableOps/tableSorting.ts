export function createTableSorting({ ensureTableState, confirmDiscardPending, executeTableQuery, syncSortState }) {
  async function applyTableSort(tab, field, direction) {
    ensureTableState(tab)
    if (!(await confirmDiscardPending(tab))) return
    tab.sorts = field ? [{ field, order: direction || 'ASC' }] : []
    syncSortState(tab)
    await executeTableQuery(tab, 1)
  }

  async function setTableSort(tab, field, append = false) {
    ensureTableState(tab)
    if (!(await confirmDiscardPending(tab))) return
    const existing = tab.sorts.find((item) => item.field === field)
    if (append) {
      if (!existing) {
        tab.sorts.push({ field, order: 'ASC' })
      } else if (existing.order === 'ASC') {
        existing.order = 'DESC'
      } else {
        tab.sorts = tab.sorts.filter((item) => item !== existing)
      }
    } else if (tab.sorts.length && tab.sorts[0].field === field) {
      if (tab.sorts[0].order === 'ASC') {
        tab.sorts[0].order = 'DESC'
      } else {
        tab.sorts = []
      }
    } else {
      tab.sorts = [{ field, order: 'ASC' }]
    }
    syncSortState(tab)
    await executeTableQuery(tab, 1)
  }

  async function addTableSort(tab, field) {
    ensureTableState(tab)
    if (!field || tab.sorts.some((item) => item.field === field)) return
    if (!(await confirmDiscardPending(tab))) return
    tab.sorts.push({ field, order: 'ASC' })
    syncSortState(tab)
    await executeTableQuery(tab, 1)
  }

  async function appendTableSort(tab, field, order = 'ASC') {
    ensureTableState(tab)
    if (!field) return
    if (!(await confirmDiscardPending(tab))) return
    const existing = tab.sorts.find((item) => item.field === field)
    if (existing) {
      existing.order = order === 'DESC' ? 'DESC' : 'ASC'
    } else {
      tab.sorts.push({ field, order: order === 'DESC' ? 'DESC' : 'ASC' })
    }
    syncSortState(tab)
    await executeTableQuery(tab, 1)
  }

  async function clearTableSort(tab) {
    ensureTableState(tab)
    if (!(await confirmDiscardPending(tab))) return
    tab.sorts = []
    syncSortState(tab)
    await executeTableQuery(tab, 1)
  }

  async function changeTableSortOrder(tab, field, order) {
    ensureTableState(tab)
    const entry = tab.sorts.find((item) => item.field === field)
    if (!entry) return
    if (!(await confirmDiscardPending(tab))) return
    entry.order = order === 'DESC' ? 'DESC' : 'ASC'
    syncSortState(tab)
    await executeTableQuery(tab, 1)
  }

  async function changeTableSortField(tab, index, field) {
    ensureTableState(tab)
    const entry = tab.sorts[index]
    if (!entry || !field || entry.field === field) return
    if (tab.sorts.some((item, itemIndex) => itemIndex !== index && item.field === field)) return
    if (!(await confirmDiscardPending(tab))) return
    entry.field = field
    syncSortState(tab)
    await executeTableQuery(tab, 1)
  }

  async function removeTableSort(tab, field) {
    ensureTableState(tab)
    if (!(await confirmDiscardPending(tab))) return
    tab.sorts = tab.sorts.filter((item) => item.field !== field)
    syncSortState(tab)
    await executeTableQuery(tab, 1)
  }

  async function moveTableSort(tab, index, delta) {
    ensureTableState(tab)
    const target = index + delta
    if (target < 0 || target >= tab.sorts.length || !tab.sorts[index]) return
    if (!(await confirmDiscardPending(tab))) return
    const entry = tab.sorts[index]
    tab.sorts.splice(index, 1)
    tab.sorts.splice(target, 0, entry)
    syncSortState(tab)
    await executeTableQuery(tab, 1)
  }

  return {
    applyTableSort,
    setTableSort,
    addTableSort,
    appendTableSort,
    clearTableSort,
    changeTableSortOrder,
    changeTableSortField,
    moveTableSort,
    removeTableSort
  }
}
