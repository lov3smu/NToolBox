import { t } from '@/i18n'
import { markRaw } from 'vue'
import { dbExecuteQuery } from '@/api'
import { copyToClipboard } from '@/utils/clipboard'
import { logError } from '@/utils/log'

const PAGE_CACHE_LIMIT = 12

export function createPagination(state, api) {
  const { lastExecutedSql, lastExecutedTime, limitCount } = state
  let requestSeq = 0

  async function firstPage(tab) {
    if (!tab.queryResult || tab.queryResult.currentPage <= 1) return
    await loadPageData(tab, 1)
  }

  async function lastPage(tab) {
    if (!tab.queryResult || tab.queryResult.currentPage >= tab.queryResult.totalPages) return
    await loadPageData(tab, tab.queryResult.totalPages)
  }

  async function prevPage(tab) {
    if (!tab.queryResult || tab.queryResult.currentPage <= 1) return
    await loadPageData(tab, tab.queryResult.currentPage - 1)
  }

  async function nextPage(tab) {
    if (!tab.queryResult || tab.queryResult.currentPage >= tab.queryResult.totalPages) return
    await loadPageData(tab, tab.queryResult.currentPage + 1)
  }

  async function jumpToPage(tab) {
    if (!tab.queryResult || !tab.queryResult.jumpPage) return
    const targetPage = Math.max(1, Math.min(tab.queryResult.jumpPage, tab.queryResult.totalPages))
    await loadPageData(tab, targetPage)
  }

  async function loadPageData(tab, page) {
    if (tab.type === 'table') {
      const hasPending =
        Object.keys(tab.rowEdits || {}).length > 0 ||
        Object.keys(tab.rowDeletes || {}).length > 0 ||
        (tab.rowInserts || []).length > 0
      if (hasPending) {
        const confirmed = await api.showConfirm(t('翻页会丢弃未保存的修改，是否继续？'))
        if (!confirmed) return
      }
      await api.executeTableQuery(tab, page)
      return
    }

    if (!tab.connectionName || !tab.sqlQuery) return

    const pageCache = tab.queryResult.pageCache instanceof Map ? tab.queryResult.pageCache : null
    const cachedPage = pageCache?.get(page)
    if (cachedPage) {
      // 命中缓存时作废仍在途的请求，避免旧响应覆盖刚显示的缓存页
      tab.requestId = null
      tab.executing = false
      Object.assign(tab.queryResult, {
        success: true,
        rows: cachedPage.rows,
        fields: cachedPage.fields,
        error: null,
        canceled: false,
        rowCount: cachedPage.rows.length,
        truncated: false,
        currentPage: page,
        jumpPage: page
      })
      return
    }

    let sql = tab.sqlQuery.trim()
    if (!/^\s*select\b/i.test(sql)) return

    const pageSize = Math.max(1, Number(limitCount.value) || 100)
    const offset = (page - 1) * pageSize

    sql = sql.replace(/\s+limit\s+(?:\d+\s*,\s*)?\d+(?:\s+offset\s+\d+)?\s*;?\s*$/i, '')
    if (sql.toLowerCase().endsWith(';')) {
      sql = sql.slice(0, -1)
    }
    sql = `${sql} LIMIT ${offset}, ${pageSize}`

    tab.executing = true
    tab.canceling = false
    const requestId = `${tab.id}_${Date.now()}_${++requestSeq}`
    tab.requestId = requestId

    try {
      const startedAt = Date.now()
      const result = await dbExecuteQuery(tab.connectionName, sql, [], {
        autoLimit: false,
        requestId,
        database: tab.database
      })
      // 快速翻页时只接受当前请求的响应
      if (tab.requestId !== requestId) return
      const duration = Date.now() - startedAt

      if (!tab.queryResult) return

      lastExecutedSql.value = sql
      lastExecutedTime.value = duration

      Object.assign(tab.queryResult, {
        success: result.success,
        rows: result.rows,
        fields: result.fields,
        error: result.error,
        canceled: result.canceled,
        duration,
        rowCount: result.rowCount || 0,
        truncated: Boolean(result.truncated),
        currentPage: page,
        jumpPage: page
      })
      if (result.success && pageCache && Array.isArray(result.rows)) {
        pageCache.set(page, { rows: markRaw(result.rows), fields: result.fields })
        if (pageCache.size > PAGE_CACHE_LIMIT) pageCache.delete(pageCache.keys().next().value)
      }
    } catch (error) {
      logError('分页查询失败:', error)
      if (tab.requestId !== requestId) return
      if (tab.queryResult) {
        Object.assign(tab.queryResult, { success: false, error: error.message })
      }
    } finally {
      // 仅复位当前请求的状态，旧请求不能清掉新请求的 executing
      if (tab.requestId === requestId) {
        tab.executing = false
        tab.canceling = false
        tab.requestId = null
      }
    }
  }

  async function copyLastSql() {
    if (!lastExecutedSql.value) return
    const copied = await copyToClipboard(lastExecutedSql.value)
    await api.showMessage(copied ? t('已复制 SQL') : t('复制失败'), copied ? 'success' : 'error')
  }

  return { firstPage, lastPage, prevPage, nextPage, jumpToPage, loadPageData, copyLastSql }
}
