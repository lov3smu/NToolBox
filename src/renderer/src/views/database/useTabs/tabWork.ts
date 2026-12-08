import { t } from '@/i18n'
import { getResultPendingCounts, hasResultPendingChanges } from './resultState'

// 标签页未保存工作的统计与提示文案（纯函数）

export function tabHasPendingWork(tab) {
  if (!tab) return false
  if (tab.inTransaction) return true
  if (tab.type === 'table') {
    return (
      Object.keys(tab.rowEdits || {}).length > 0 ||
      Object.keys(tab.rowDeletes || {}).length > 0 ||
      (tab.rowInserts || []).length > 0
    )
  }
  if (tab.type === 'query') {
    return (tab.queryResults || []).some(hasResultPendingChanges)
  }
  return false
}

export function tabPendingChangeCount(tab) {
  if (!tab) return 0
  if (tab.type === 'table') {
    return (
      Object.keys(tab.rowEdits || {}).length + Object.keys(tab.rowDeletes || {}).length + (tab.rowInserts || []).length
    )
  }
  if (tab.type === 'query') {
    return (tab.queryResults || []).reduce((sum, result) => {
      const counts = getResultPendingCounts(result)
      return sum + counts.updated + counts.deleted + counts.inserted
    }, 0)
  }
  return 0
}

export function collectTabWork(list) {
  const summary = { queries: 0, changes: 0, transactions: 0, running: 0, total: 0 }
  const txConnections = new Set()
  for (const tab of list || []) {
    if (tab.type === 'query' && String(tab.sqlQuery || '').trim()) summary.queries += 1
    summary.changes += tabPendingChangeCount(tab)
    if (tab.inTransaction && tab.connectionName) txConnections.add(tab.connectionName)
    if (tab.executing) summary.running += 1
  }
  summary.transactions = txConnections.size
  summary.total = summary.queries + summary.changes + summary.transactions + summary.running
  return summary
}

export function formatTabWork(summary) {
  const parts: any[] = []
  if (summary?.queries) parts.push(t('未保存的查询 {p0} 个', { p0: summary.queries }))
  if (summary?.changes) parts.push(t('未提交的修改 {p0} 处', { p0: summary.changes }))
  if (summary?.transactions) parts.push(t('进行中的事务 {p0} 个', { p0: summary.transactions }))
  if (summary?.running) parts.push(t('正在执行的查询 {p0} 个', { p0: summary.running }))
  return parts.join(' · ')
}
