import { markRaw } from 'vue'
import { t } from '@/i18n'
import {
  dbBeginTransaction,
  dbCancelQuery,
  dbCommitTransaction,
  dbExecuteQuery,
  dbExplainQuery,
  dbRollbackTransaction,
  getConfig
} from '@/api'
import { bindSqlParams, extractSqlParams } from '../sqlParams'
import { logError } from '@/utils/log'
import { hasResultPendingChanges } from './resultState'

// 查询标签页：创建、语句拆分执行与结果记录、停止/分析、格式化/清空、事务与结果对比

export function createQueryTabs(deps) {
  const {
    activeTabId,
    api,
    autoLimit,
    connections,
    explainDialog,
    lastExecutedSql,
    lastExecutedTime,
    limitCount,
    options,
    resultCompareDialog,
    resolveResultEditing,
    sqlParamsDialog,
    tabs,
    transactionConnections
  } = deps

  function createQueryTab(connName, dbName = '', options: any = {}) {
    const { name = t('无标题-查询'), sqlQuery = '', previewKey = null } = options

    if (previewKey) {
      const existingTab = tabs.value.find((t) => t.previewKey === previewKey)
      if (existingTab) {
        existingTab.connectionName = connName
        existingTab.database = dbName
        existingTab.sqlQuery = sqlQuery
        activeTabId.value = existingTab.id
        return existingTab
      }
    }

    const queryId = `query_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

    tabs.value.push({
      id: queryId,
      name,
      type: 'query',
      closable: true,
      connectionName: connName,
      database: dbName,
      sqlQuery,
      previewKey,
      queryResult: null,
      queryResults: [],
      activeResultIndex: 0,
      executing: false,
      canceling: false,
      requestId: null,
      inTransaction: false,
      editorRef: null
    })

    activeTabId.value = queryId

    return tabs.value.find((t) => t.id === queryId)
  }

  function getExecutionSql(tab) {
    let sqlContent = tab.sqlQuery
    if (tab.editorRef && tab.editorRef.getSelectionOrAll) {
      sqlContent = tab.editorRef.getSelectionOrAll()
    }
    return sqlContent
  }

  async function ensureTabConnection(tab) {
    const conn = connections.value.find((item) => item.name === tab.connectionName)
    if (conn && !conn.active) {
      api.selectConnection(conn)
      await api.connectToDatabase()
    }
    return conn
  }

  function getRiskyStatements(statements) {
    const risks: any[] = []
    for (const raw of statements) {
      const sql = String(raw || '').trim()
      if (!sql) continue
      const head = sql.replace(/^(?:\/\*[\s\S]*?\*\/|--[^\n]*(?:\n|$)|#[^\n]*(?:\n|$)|\s)+/g, '')
      if (/^drop\b/i.test(head)) {
        risks.push({ sql, reason: /^drop\s+database\b/i.test(head) ? t('删除数据库') : t('删除对象') })
      } else if (/^truncate\b/i.test(head)) {
        risks.push({ sql, reason: t('清空表数据') })
      } else if (/^(update|delete)\b/i.test(head) && !/\bwhere\b/i.test(head)) {
        risks.push({ sql, reason: t('缺少 WHERE 条件') })
      }
    }
    return risks
  }

  async function confirmRiskyStatements(statements) {
    let safeMode
    try {
      const config = await getConfig()
      safeMode = config?.database?.safe_mode !== false
    } catch {
      safeMode = true
    }
    if (!safeMode) return true

    const risks = getRiskyStatements(statements)
    if (!risks.length) return true

    const preview = risks
      .slice(0, 3)
      .map((risk, index) => `${index + 1}. [${risk.reason}] ${risk.sql.split('\n')[0].slice(0, 120)}`)
      .join('\n')
    const more = risks.length > 3 ? t('… 另有 {count} 条', { count: risks.length - 3 }) : ''
    const message = [
      t('检测到 {count} 条高风险语句：', { count: risks.length }),
      preview,
      more,
      '',
      t('确认继续执行吗？')
    ]
      .filter(Boolean)
      .join('\n')
    return api.showConfirm(message, t('安全模式'))
  }

  function requestSqlParamValues(names, sql) {
    return new Promise((resolve) => {
      sqlParamsDialog.value = {
        show: true,
        sql,
        params: names.map((name) => ({ name, value: '' })),
        resolve
      }
    })
  }

  const isParamValueEmpty = (value) => value === '' || value === undefined || value === null

  function positionToLineColumn(text, offset) {
    const clamped = Math.max(0, Math.min(Number(offset) || 0, text.length))
    const before = text.slice(0, clamped)
    return {
      line: before.split('\n').length,
      column: clamped - before.lastIndexOf('\n')
    }
  }

  function locateSqlError(sqlContent, statementSql, statementOffset, result) {
    const base = sqlContent.indexOf(statementSql, statementOffset)
    const statementStart = base >= 0 ? base : statementOffset
    const position = Number(result?.position)
    if (Number.isFinite(position) && position > 0) {
      return positionToLineColumn(sqlContent, statementStart + position - 1)
    }
    const match = /at line (\d+)/i.exec(String(result?.error || ''))
    if (match) {
      const statementLine = Number(match[1]) || 1
      const prefixLines = sqlContent.slice(0, statementStart).split('\n').length - 1
      return { line: prefixLines + statementLine, column: 1 }
    }
    return null
  }

  async function executeQueryForTab(tab, sqlOverride) {
    if (!tab.connectionName) return
    // 同一标签页只允许一个执行流程，避免并发请求互相覆盖结果
    if (tab.executing) return

    const sqlContent = typeof sqlOverride === 'string' && sqlOverride.trim() ? sqlOverride : getExecutionSql(tab)
    if (!sqlContent || sqlContent.trim() === '') return

    if ((tab.queryResults || []).some(hasResultPendingChanges)) {
      const confirmed = await api.showConfirm(t('当前结果有未提交的修改，重新执行会丢弃这些修改，是否继续？'))
      if (!confirmed) return
    }

    await ensureTabConnection(tab)

    const statements = api.parseSqlStatements(sqlContent)
    if (statements.length === 0) return

    if (!(await confirmRiskyStatements(statements))) return

    if (!(await api.confirmSqlAudit(statements))) return

    const paramNames = [...new Set(statements.flatMap((statement) => extractSqlParams(statement)))] as string[]
    let paramValues: any = {}
    if (paramNames.length) {
      const values: any = await requestSqlParamValues(paramNames, sqlContent)
      if (!values) return
      const missing = paramNames.filter((name) => isParamValueEmpty(values[name]))
      if (missing.length) {
        await api.showMessage(t('参数未填写: {p0}', { p0: missing.join(', ') }), 'warning')
        return
      }
      paramValues = values
    }

    tab.executing = true
    tab.canceling = false
    // 本次执行的唯一标识：旧请求返回后只有在标识仍然匹配时才允许落地
    const runId = `${tab.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    tab.runId = runId

    if (tab.queryResult?.success && Array.isArray(tab.queryResult.rows)) {
      tab.previousResult = {
        rows: tab.queryResult.rows,
        fields: tab.queryResult.fields,
        sql: tab.queryResult.displaySql || tab.queryResult.sql,
        capturedAt: Date.now()
      }
    }

    tab.queryResults = []
    tab.activeResultIndex = 0
    tab.resultSortField = null
    tab.resultSortDirection = null
    const limitValue = autoLimit.value ? limitCount.value : 100000
    let statementOffset = 0
    let reconnected = false

    try {
      for (let i = 0; i < statements.length; i++) {
        const originalSql = statements[i].trim()
        let sql = originalSql
        if (sql.toLowerCase().endsWith(';')) {
          sql = sql.slice(0, -1)
        }
        const statementStart = Math.max(statementOffset, sqlContent.indexOf(originalSql, statementOffset))
        statementOffset = statementStart + originalSql.length

        const bound = bindSqlParams(sql, paramValues)
        sql = bound.sql
        const statementParams = bound.params
        const isSelect = /^\s*(select|with)\b/i.test(sql)
        const hasLimit = /\blimit\b/i.test(sql)
        const requestId = `${runId}_${i}`

        const startTime = Date.now()
        // requestId 必须在 await 之前写入，停止按钮才能取消正在执行的查询
        tab.requestId = requestId
        const result = await dbExecuteQuery(tab.connectionName, sql, statementParams, {
          autoLimit: isSelect && !hasLimit,
          limit: limitValue,
          requestId,
          database: tab.database
        })
        // 执行被新流程/关闭接管时丢弃迟到结果
        if (tab.runId !== runId) break
        tab.requestId = null
        if (result.reconnected) reconnected = true
        const endTime = Date.now()

        let totalRows = result.rowCount || (result.rows ? result.rows.length : 0)
        if (result.success && isSelect && !hasLimit && !tab.canceling) {
          try {
            const countResult = await dbExecuteQuery(
              tab.connectionName,
              `SELECT COUNT(*) AS total FROM (${sql}) AS __ntb_count`,
              statementParams,
              { autoLimit: false, database: tab.database }
            )
            if (tab.runId !== runId) break
            if (countResult.success && countResult.rows?.[0]) {
              totalRows = Number(countResult.rows[0].total) || totalRows
            }
          } catch {
            // 计数失败时回退到当前结果行数
          }
        }

        const totalPages = isSelect && totalRows > limitValue ? Math.ceil(totalRows / limitValue) : 1

        const entry = {
          index: i,
          name: t('结果({p0})', { p0: i + 1 }),
          sql,
          displaySql: originalSql,
          params: statementParams,
          success: result.success,
          canceled: result.canceled,
          rows: markRaw(result.rows || []),
          fields: result.fields,
          error: result.error,
          errorLocation: result.success ? null : locateSqlError(sqlContent, originalSql, statementStart, result),
          duration: endTime - startTime,
          rowCount: result.rowCount || 0,
          truncated: Boolean(result.truncated),
          totalRows,
          currentPage: 1,
          totalPages,
          pageSize: limitValue,
          pageCache: new Map(),
          jumpPage: 1,
          isSelect
        }
        tab.queryResults.push(entry)
        if (entry.success && entry.isSelect && Array.isArray(entry.rows)) {
          entry.pageCache.set(1, { rows: entry.rows, fields: entry.fields })
        }
        if (entry.isSelect) {
          await resolveResultEditing(tab, entry)
        }

        lastExecutedSql.value = originalSql
        lastExecutedTime.value = endTime - startTime

        api.pushHistory?.({
          sql: originalSql,
          connectionName: tab.connectionName,
          database: tab.database,
          duration: endTime - startTime,
          success: result.success,
          error: result.error || ''
        })

        if (!entry.success && options.stopOnError?.value) break
        // 已请求停止：记录当前结果后不再执行后续语句
        if (tab.canceling) break
      }

      if (tab.runId !== runId) return
      tab.queryResult = tab.queryResults[0]
      if (reconnected) {
        await api.showMessage(t('连接已断开，已自动重连并重新执行'), 'warning')
      }
    } catch (error) {
      logError('执行查询失败:', error)
      if (tab.runId !== runId) return
      tab.queryResults = [
        {
          index: 0,
          name: t('结果(1)'),
          sql: sqlContent,
          success: false,
          error: error.message,
          errorLocation: null
        }
      ]
      tab.queryResult = tab.queryResults[0]
    } finally {
      // 只有当前执行流程才能复位状态，避免迟到请求清掉新请求的 executing
      if (tab.runId === runId) {
        tab.executing = false
        tab.canceling = false
        tab.requestId = null
        tab.runId = null
      }
    }
  }

  function switchResultTab(tab, index) {
    if (tab.queryResults && tab.queryResults[index]) {
      tab.activeResultIndex = index
      tab.queryResult = tab.queryResults[index]
    }
  }

  function openResultCompare(tab) {
    if (!tab?.queryResult?.success || !tab.previousResult) return
    resultCompareDialog.value = { show: true, tab }
  }

  function closeResultCompare() {
    resultCompareDialog.value.show = false
    resultCompareDialog.value.tab = null
  }

  async function stopQueryForTab(tab) {
    if (!tab.executing) return
    // 两条语句之间可能暂时没有 requestId，标记取消后由执行流程自行收尾
    tab.canceling = true
    if (!tab.requestId) return
    const result = await dbCancelQuery(tab.connectionName, tab.requestId)
    if (!result.success) {
      tab.canceling = false
      await api.showMessage(result.error || t('无法取消查询'), 'warning')
    }
  }

  async function explainQueryForTab(tab) {
    if (!tab.connectionName) return
    const sqlContent = getExecutionSql(tab)
    if (!sqlContent || !sqlContent.trim()) {
      await api.showMessage(t('请输入要分析的 SQL'), 'warning')
      return
    }

    explainDialog.value = { show: true, tab, result: null, loading: true }
    try {
      const result = await dbExplainQuery(tab.connectionName, tab.database, sqlContent)
      explainDialog.value = { show: true, tab, result, loading: false }
    } catch (error) {
      explainDialog.value = {
        show: true,
        tab,
        result: { success: false, error: error.message },
        loading: false
      }
    }
  }

  function formatSqlForTab(tab) {
    if (!tab.sqlQuery) return

    let sql = tab.sqlQuery

    sql = sql.replace(/\s+/g, ' ')

    const keywords = [
      'SELECT',
      'FROM',
      'WHERE',
      'AND',
      'OR',
      'ORDER BY',
      'GROUP BY',
      'HAVING',
      'LIMIT',
      'INSERT',
      'UPDATE',
      'DELETE',
      'CREATE',
      'ALTER',
      'DROP',
      'JOIN',
      'LEFT JOIN',
      'RIGHT JOIN',
      'INNER JOIN',
      'ON',
      'AS',
      'SET',
      'VALUES',
      'INTO'
    ]

    keywords.forEach((keyword) => {
      const regex = new RegExp(`\\b${keyword}\\b`, 'gi')
      sql = sql.replace(regex, keyword.toUpperCase())
    })

    keywords.forEach((keyword) => {
      const regex = new RegExp(`\\s*${keyword.toUpperCase()}\\s*`, 'g')
      if (
        keyword === 'SELECT' ||
        keyword === 'FROM' ||
        keyword === 'WHERE' ||
        keyword === 'ORDER BY' ||
        keyword === 'GROUP BY' ||
        keyword === 'HAVING' ||
        keyword === 'LIMIT'
      ) {
        sql = sql.replace(regex, `\n${keyword.toUpperCase()}\n`)
      } else if (keyword === 'AND' || keyword === 'OR' || keyword === 'ON') {
        sql = sql.replace(regex, `\n  ${keyword.toUpperCase()}\n`)
      }
    })

    sql = sql.replace(/\n\s*\n/g, '\n')
    sql = sql.trim()

    tab.sqlQuery = sql

    if (tab.editorRef && tab.editorRef.setContent) {
      tab.editorRef.setContent(sql)
    }
  }

  function clearQueryForTab(tab) {
    tab.sqlQuery = ''
    tab.queryResult = null
    tab.queryResults = []
    tab.activeResultIndex = 0
    tab.resultSortField = null
    tab.resultSortDirection = null
  }

  async function beginTransactionForTab(tab) {
    if (!tab.connectionName) return
    const result = await dbBeginTransaction(tab.connectionName, tab.database)
    if (result.success) {
      tab.inTransaction = true
      if (!transactionConnections.value.includes(tab.connectionName)) {
        transactionConnections.value.push(tab.connectionName)
      }
      await api.showMessage(t('事务已开始'), 'success')
    } else {
      await api.showMessage(result.error || t('开始事务失败'), 'error')
    }
  }

  async function commitTransactionForTab(tab) {
    const result = await dbCommitTransaction(tab.connectionName)
    if (result.success) {
      tab.inTransaction = false
      transactionConnections.value = transactionConnections.value.filter((name) => name !== tab.connectionName)
      await api.showMessage(t('事务已提交'), 'success')
    } else {
      await api.showMessage(result.error || t('提交事务失败'), 'error')
    }
  }

  async function rollbackTransactionForTab(tab) {
    const result = await dbRollbackTransaction(tab.connectionName)
    if (result.success) {
      tab.inTransaction = false
      transactionConnections.value = transactionConnections.value.filter((name) => name !== tab.connectionName)
      await api.showMessage(t('事务已回滚'), 'success')
    } else {
      await api.showMessage(result.error || t('回滚事务失败'), 'error')
    }
  }

  return {
    createQueryTab,
    executeQueryForTab,
    switchResultTab,
    openResultCompare,
    closeResultCompare,
    stopQueryForTab,
    explainQueryForTab,
    formatSqlForTab,
    clearQueryForTab,
    beginTransactionForTab,
    commitTransactionForTab,
    rollbackTransactionForTab
  }
}
