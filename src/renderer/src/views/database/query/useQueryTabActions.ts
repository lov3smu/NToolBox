import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import { t } from '@/i18n'
import { copyToClipboard } from '@/utils/clipboard'
import { formatCellInput, isBinaryColumn } from '../cellFormat'
import { buildRowsText } from '@shared/sendTo'

// 查询标签页工具栏与编辑器交互：连接/库选项、执行与事务、分栏拖拽、内联 AI、结果发送/CSV 复制
export function useQueryTabActions(props) {
  const databaseStore: any = inject('database')
  const {
    beginTransactionForTab,
    clearQueryForTab,
    commitTransactionForTab,
    connections,
    executeQueryForTab,
    explainQueryForTab,
    formatCellValue,
    formatSqlForTab,
    compressSqlForTab,
    getResultCellValue,
    getTabDatabases,
    getTabPlaceholder,
    getTabSchema,
    getTabTables,
    loadTabSchema,
    onTabConnectionChange,
    onTabDatabaseChange,
    openAiDialog,
    openExportDialog,
    openHistoryDialog,
    openResultCompare,
    querySnippets,
    resultColumnMeta,
    rollbackTransactionForTab,
    saveSnippetFromTab,
    showMessage,
    stopQueryForTab,
    switchResultTab
  } = databaseStore

  const connectionOptions = computed(() => [
    { value: '', label: '' },
    ...(connections.value || []).map((conn) => conn.name)
  ])

  const databaseOptions = computed(() => [{ value: '', label: '' }, ...(getTabDatabases(props.tab) || [])])

  watch(
    () => [props.tab.connectionName, props.tab.database],
    ([connectionName, database]) => {
      if (connectionName && database) loadTabSchema(props.tab)
    },
    { immediate: true }
  )

  const resizingTabId = ref(null)
  const inlineAiVisible = ref(false)
  const inlineAiText = ref('')
  const inlineAiEditor = ref(null)
  let stopQueryResize = null

  const tabEngine = computed(
    () => connections.value?.find((conn) => conn.name === props.tab.connectionName)?.engine || 'mysql'
  )

  function notifyInvalidCell(message) {
    showMessage(message, 'warning')
  }

  function openInlineAiForTab(tab) {
    const selected = tab.editorRef?.getSelection?.() || ''
    if (!selected.trim()) {
      showMessage(t('请先在编辑器中选择要处理的 SQL'), 'warning')
      return
    }
    inlineAiText.value = selected
    inlineAiEditor.value = tab.editorRef
    inlineAiVisible.value = true
  }

  function applyInlineAi(result) {
    inlineAiEditor.value?.replaceSelection?.(result)
    showMessage(t('已替换选中 SQL'), 'success')
  }

  function executeEditorStatement(tab, sql) {
    if (tab.executing) return
    executeQueryForTab(tab, sql)
  }

  function escapeCsvCell(value) {
    if (value === null || value === undefined) return ''
    const text = String(value)
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }

  const sendMenu = ref({ show: false, x: 0, y: 0 })
  const sendResource = ref(null)

  async function openSendMenuForResult(event, tab) {
    const result = tab.queryResult
    const text = buildRowsText(result?.fields || [], result?.rows || [])
    if (!text) {
      await showMessage(t('当前结果没有可发送的数据'), 'warning')
      return
    }
    sendResource.value = { kind: 'text', title: t('查询结果'), text }
    const rect = event.currentTarget.getBoundingClientRect()
    sendMenu.value = { show: true, x: rect.right - 252, y: rect.bottom + 6 }
  }

  async function onSendDone(target) {
    await showMessage(t('已发送到 {name}', { name: t(target.name) }), 'success')
  }

  function isEditableResultField(result, fieldName) {
    const meta = resultColumnMeta(result, fieldName)
    if (!meta) return false
    if (/GENERATED/i.test(String(meta.extra || ''))) return false
    return !isBinaryColumn(meta.dataType || meta.columnType)
  }

  function resultCellInputValue(result, row, fieldName) {
    return formatCellInput(getResultCellValue(result, row, fieldName))
  }

  async function copyResultCsv(tab) {
    const result = tab.queryResult
    const rows = result?.rows || []
    const fields = (result?.fields || []).map((field) => field.name)
    if (!rows.length || !fields.length) {
      await showMessage(t('当前结果没有可复制的数据'), 'warning')
      return
    }
    const lines = [fields.map(escapeCsvCell).join(',')]
    for (const row of rows) {
      lines.push(fields.map((field) => escapeCsvCell(row[field])).join(','))
    }
    const copied = await copyToClipboard(lines.join('\n'))
    await showMessage(
      copied ? t('已复制 {p0} 行 CSV', { p0: rows.length }) : t('复制失败'),
      copied ? 'success' : 'error'
    )
  }

  function resultViewOf(tab) {
    if (tab.queryResult?.editMode) return 'table'
    return tab.resultView === 'chart' ? 'chart' : 'table'
  }

  function showChartView(tab) {
    tab.resultView = 'chart'
    if ((tab.editorRatio ?? 50) > 40) tab.editorRatio = 40
  }

  function editorRatio(tab) {
    return tab.editorRatio ?? 50
  }

  function startQueryResize(event, tab) {
    if (event.button !== 0) return
    const body = event.currentTarget.parentElement
    const editor = event.currentTarget.previousElementSibling
    if (!body || !editor) return

    const bodyHeight = body.getBoundingClientRect().height
    if (!bodyHeight) return

    const startY = event.clientY
    const startHeight = editor.getBoundingClientRect().height
    stopQueryResize?.()
    resizingTabId.value = tab.id

    const onMove = (moveEvent) => {
      const next = ((startHeight + moveEvent.clientY - startY) / bodyHeight) * 100
      tab.editorRatio = Math.min(80, Math.max(20, next))
    }

    const stop = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      document.body.classList.remove('db-resizing-query')
      resizingTabId.value = null
      if (stopQueryResize === stop) stopQueryResize = null
    }

    stopQueryResize = stop
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    document.body.classList.add('db-resizing-query')
    event.preventDefault()
  }

  onBeforeUnmount(() => {
    stopQueryResize?.()
  })

  function revealErrorLocation(tab) {
    const location = tab.queryResult?.errorLocation
    if (!location) return
    tab.editorRef?.revealPosition?.(location.line, location.column)
  }

  return {
    connectionOptions,
    databaseOptions,
    tabEngine,
    resizingTabId,
    startQueryResize,
    editorRatio,
    inlineAiVisible,
    inlineAiText,
    openInlineAiForTab,
    applyInlineAi,
    executeEditorStatement,
    notifyInvalidCell,
    resultViewOf,
    showChartView,
    revealErrorLocation,
    sendMenu,
    sendResource,
    openSendMenuForResult,
    onSendDone,
    copyResultCsv,
    isEditableResultField,
    resultCellInputValue,
    resultColumnMeta,
    formatCellValue,
    getResultCellValue,
    onTabConnectionChange,
    onTabDatabaseChange,
    executeQueryForTab,
    stopQueryForTab,
    beginTransactionForTab,
    commitTransactionForTab,
    rollbackTransactionForTab,
    switchResultTab,
    openResultCompare,
    querySnippets,
    getTabTables,
    getTabDatabases,
    getTabSchema,
    getTabPlaceholder,
    openHistoryDialog,
    saveSnippetFromTab,
    openAiDialog,
    explainQueryForTab,
    openExportDialog,
    formatSqlForTab,
    compressSqlForTab,
    clearQueryForTab
  }
}
