import { t } from '@/i18n'
import { dbRollbackTransaction } from '@/api'
import { matchesAccelerator } from '@/utils/shortcut'
import { DEFAULT_SHORTCUT_ACTIONS } from '@shared/shortcutActions'
import { tabHasPendingWork } from './tabWork'

// 标签页激活/关闭：快捷键执行、关闭前工作确认与事务释放

export function createTabLifecycle(deps) {
  const { activeTabId, api, executeQueryForTab, options, tabs, transactionConnections } = deps

  function getShortcutSql(tab) {
    const editor = tab.editorRef
    const selected = editor?.getSelection?.() || ''
    if (selected.trim()) return selected
    const statement = editor?.getStatementAtCursor?.() || ''
    if (statement.trim()) return statement
    return tab.sqlQuery
  }

  function handleKeyDown(e) {
    const accelerator = options.runShortcut?.value || DEFAULT_SHORTCUT_ACTIONS.database_run
    if (!matchesAccelerator(e, accelerator)) return
    const activeTab = tabs.value.find((t) => t.id === activeTabId.value)
    if (activeTab?.type === 'query' && activeTab.sqlQuery && activeTab.connectionName && !activeTab.executing) {
      e.preventDefault()
      executeQueryForTab(activeTab, getShortcutSql(activeTab))
    }
  }

  async function releaseTabTransactions(list) {
    const names = new Set(
      (list || []).filter((tab) => tab.inTransaction && tab.connectionName).map((tab) => tab.connectionName)
    )
    if (!names.size) return
    for (const name of names) {
      try {
        await dbRollbackTransaction(name)
      } catch {
        // 关闭前忽略回滚失败，避免阻塞流程
      }
    }
    for (const tab of tabs.value) {
      if (names.has(tab.connectionName)) tab.inTransaction = false
    }
    transactionConnections.value = transactionConnections.value.filter((name) => !names.has(name))
  }

  async function releaseTabTransaction(tab) {
    try {
      await dbRollbackTransaction(tab.connectionName)
    } catch {
      // 关闭标签时忽略回滚失败，避免阻塞关闭
    }
    for (const item of tabs.value) {
      if (item.connectionName === tab.connectionName) item.inTransaction = false
    }
    transactionConnections.value = transactionConnections.value.filter((name) => name !== tab.connectionName)
  }

  async function confirmCloseTabs(list) {
    const risky = (list || []).filter(tabHasPendingWork)
    if (!risky.length) return true
    const hasTransaction = risky.some((tab) => tab.inTransaction)
    const message = hasTransaction
      ? t('有标签正在执行事务或包含未提交的修改，关闭后将回滚事务并丢弃修改，是否继续？')
      : t('有标签包含未提交的修改，关闭后将丢弃这些修改，是否继续？')
    if (!(await api.showConfirm(message))) return false
    for (const tab of risky) {
      if (tab.inTransaction) await releaseTabTransaction(tab)
    }
    return true
  }

  async function closeOtherTabs(tabId) {
    const currentTab = tabs.value.find((t) => t.id === tabId)
    if (!currentTab) return

    const closing = tabs.value.filter((tab) => tab.closable && tab.id !== tabId)
    if (!(await confirmCloseTabs(closing))) {
      api.hideTabContextMenu()
      return
    }

    tabs.value = tabs.value.filter((t) => t.id === tabId || !t.closable)

    if (!tabs.value.find((t) => t.id === activeTabId.value)) {
      activeTabId.value = tabId
    }

    api.hideTabContextMenu()
  }

  async function closeAllTabs() {
    const closing = tabs.value.filter((tab) => tab.closable)
    if (!(await confirmCloseTabs(closing))) {
      api.hideTabContextMenu()
      return
    }

    tabs.value = tabs.value.filter((t) => !t.closable)

    if (tabs.value.length === 0) {
      activeTabId.value = 'object'
    } else {
      activeTabId.value = tabs.value[0].id
    }

    api.hideTabContextMenu()
  }

  async function closeTabsToRight(tabId) {
    const index = tabs.value.findIndex((t) => t.id === tabId)
    if (index === -1) return

    const closing = tabs.value.slice(index + 1).filter((tab) => tab.closable)
    if (!(await confirmCloseTabs(closing))) {
      api.hideTabContextMenu()
      return
    }

    const tabsToKeep = tabs.value.slice(0, index + 1)
    const nonClosableTabs = tabs.value.filter((t) => !t.closable && tabs.value.findIndex((x) => x.id === t.id) > index)

    tabs.value = [...tabsToKeep, ...nonClosableTabs]

    if (!tabs.value.find((t) => t.id === activeTabId.value)) {
      activeTabId.value = tabId
    }

    api.hideTabContextMenu()
  }

  async function closeTabsToLeft(tabId) {
    const index = tabs.value.findIndex((t) => t.id === tabId)
    if (index === -1) return

    const closing = tabs.value.slice(0, index).filter((tab) => tab.closable)
    if (!(await confirmCloseTabs(closing))) {
      api.hideTabContextMenu()
      return
    }

    const tabsToKeep = tabs.value.slice(index)
    const nonClosableTabs = tabs.value.filter((t) => !t.closable && tabs.value.findIndex((x) => x.id === t.id) < index)

    tabs.value = [...nonClosableTabs, ...tabsToKeep]

    if (!tabs.value.find((t) => t.id === activeTabId.value)) {
      activeTabId.value = tabId
    }

    api.hideTabContextMenu()
  }

  function selectTab(tabId) {
    activeTabId.value = tabId
  }

  async function closeTab(tabId) {
    const tab = tabs.value.find((t) => t.id === tabId)
    if (!tab || !tab.closable) return
    if (!(await confirmCloseTabs([tab]))) return

    const index = tabs.value.findIndex((t) => t.id === tabId)
    tabs.value.splice(index, 1)

    if (activeTabId.value === tabId) {
      activeTabId.value = tabs.value[Math.max(0, index - 1)].id
    }
  }

  return {
    releaseTabTransactions,
    closeOtherTabs,
    closeAllTabs,
    closeTabsToRight,
    closeTabsToLeft,
    selectTab,
    closeTab,
    handleKeyDown
  }
}
