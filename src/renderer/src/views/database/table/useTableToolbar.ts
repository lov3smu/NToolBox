import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { t } from '@/i18n'
import { getEngineCapabilities } from '@shared/databaseEngines'
import { focusFirstMenuItem, handleMenuKeydown } from '@/utils/menuKeyboard'

// 表标签页工具栏与结构菜单：引擎能力、更多操作、列面板开关、结构菜单键盘导航
export function useTableToolbar(props) {
  const databaseStore: any = inject('database')
  const {
    connections,
    copyRowsAsInsert,
    exportData,
    importData,
    openErDialog,
    openStructureDialog,
    openTableDesigner,
    refreshTableData,
    toggleFilterSort
  } = databaseStore

  const currentCapabilities = computed(() =>
    getEngineCapabilities(connections.value.find((conn) => conn.name === props.tab.connectionName)?.engine)
  )

  const tabEngine = computed(
    () => connections.value.find((conn) => conn.name === props.tab.connectionName)?.engine || 'mysql'
  )

  const showColumnPanel = ref(false)
  const structureMenuOpen = ref(false)

  const moreActions = computed(() => [
    { key: 'copySql', label: t('复制 SQL'), icon: 'copy', disabled: props.tab.executing },
    { key: 'import', label: t('导入'), icon: 'upload', disabled: props.tab.executing },
    { key: 'export', label: t('导出'), icon: 'download', disabled: props.tab.executing }
  ])

  function onMoreAction(action) {
    if (action.key === 'copySql') copyRowsAsInsert(props.tab)
    else if (action.key === 'import') importData(props.tab)
    else if (action.key === 'export') exportData(props.tab)
  }

  function closeStructureMenu() {
    structureMenuOpen.value = false
  }

  const structureMenuRef = ref(null)

  async function toggleStructureMenu() {
    structureMenuOpen.value = !structureMenuOpen.value
    if (!structureMenuOpen.value) return
    await nextTick()
    focusFirstMenuItem(structureMenuRef.value)
  }

  function onStructureMenuKeydown(event) {
    handleMenuKeydown(event, structureMenuRef.value, closeStructureMenu)
  }

  onMounted(() => document.addEventListener('click', closeStructureMenu))
  onBeforeUnmount(() => document.removeEventListener('click', closeStructureMenu))

  function runStructureAction(action, tab) {
    structureMenuOpen.value = false
    action(tab)
  }

  return {
    currentCapabilities,
    tabEngine,
    showColumnPanel,
    structureMenuOpen,
    structureMenuRef,
    moreActions,
    onMoreAction,
    toggleStructureMenu,
    onStructureMenuKeydown,
    runStructureAction,
    refreshTableData,
    toggleFilterSort,
    openStructureDialog,
    openTableDesigner,
    openErDialog
  }
}
