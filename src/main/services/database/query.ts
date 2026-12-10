import { log } from '../../utils'
import { t } from '../i18n'
import { splitSqlStatements } from '../../../shared/sqlStatements'
import { getConfig } from '../config'
import { capResultRows } from '../../../shared/databaseClient'
import { emitAutomationEvent } from '../automation/index'
import { getEntry, transactions, runningQueries } from './state'
import { engineOf, openEngineSession, queryEngineSession } from './engines/index'
import { cancelPostgresQuery, explainPostgresQuery } from './engines/postgres'
import { explainSqliteQuery, runSqliteScript } from './engines/sqlite'
import {
  DEFAULT_LIMIT,
  MAX_LIMIT,
  readOnlyBlock,
  auditSqlResult,
  addLimitToQuery,
  normalizeResult,
  toErrorResult,
  runQuery,
  resolveSqlTimeout,
  quoteIdentifier
} from './helpers'

function isCanceledError(error) {
  return (
    error?.code === 'ER_QUERY_INTERRUPTED' ||
    error?.code === '57014' ||
    /canceling statement due to user request/i.test(String(error?.message || ''))
  )
}

const CONNECTION_LOST_CODES = new Set([
  'PROTOCOL_CONNECTION_LOST',
  'PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR',
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ER_CLIENT_INTERACTION_TIMEOUT',
  '57P01',
  '57P02',
  '57P03',
  '08000',
  '08001',
  '08003',
  '08004',
  '08006'
])

function isConnectionLostError(error) {
  if (!error) return false
  if (error.bridgeExited === true) return true
  if (String(error.sqlState || '').startsWith('08')) return true
  if (CONNECTION_LOST_CODES.has(String(error.code || ''))) return true
  return /connection (lost|terminated|reset|closed|refused)|server closed the connection|terminating connection/i.test(
    String(error.message || '')
  )
}

function emitQueryEvent(name, database, sql, result, duration) {
  if (result?.success === false || result?.canceled) return
  void emitAutomationEvent('database.query', {
    text: sql,
    connection: name,
    database: database || '',
    rowCount: result?.rowCount ?? result?.affectedRows ?? 0,
    size: duration
  })
}

async function executeEngineQuery(entry, name, sql, params, options, startedAt) {
  let session = null
  let shouldRelease = false
  let reconnected = false
  const requestId = options.requestId
  const tx = transactions.get(name)

  try {
    const autoLimit = options.autoLimit === true
    const limit = Math.min(MAX_LIMIT, Math.max(1, Number(options.limit) || DEFAULT_LIMIT))
    const finalSql = autoLimit ? addLimitToQuery(sql, limit) : sql
    const dbConfig = getConfig().database
    const timeout = resolveSqlTimeout(entry.config, finalSql, options.timeout ?? dbConfig.query_timeout)
    const autoReconnect = dbConfig.auto_reconnect !== false

    for (let attempt = 0; ; attempt += 1) {
      try {
        if (tx) {
          session = tx
        } else {
          session = await openEngineSession(entry, options.database)
          shouldRelease = true
        }

        if (requestId) {
          runningQueries.set(requestId, { name, backendPid: session.pid || 0 })
        }

        const { raw, fields } = await queryEngineSession(session, finalSql, params, timeout)
        const duration = Date.now() - startedAt

        log.info(`执行查询成功: ${name} (${entry.engine}), 耗时: ${duration}ms`)

        const result: any = normalizeResult(raw, fields, duration)
        if (reconnected) result.reconnected = true
        emitQueryEvent(name, options.database, sql, result, duration)
        return auditSqlResult(name, options.database, sql, result, duration, 'query')
      } catch (error) {
        if (tx || attempt > 0 || !autoReconnect || !isConnectionLostError(error)) throw error
        log.warn(`连接已断开，尝试自动重连: ${name}`)
        if (requestId) runningQueries.delete(requestId)
        session?.release(true)
        session = null
        reconnected = true
      }
    }
  } catch (error) {
    const duration = Date.now() - startedAt
    if (isCanceledError(error)) {
      log.warn(`查询已取消: ${name}`)
      return auditSqlResult(
        name,
        options.database,
        sql,
        { success: false, canceled: true, error: t('查询已取消') },
        duration,
        'query'
      )
    }
    log.error('执行查询失败:', error)
    return auditSqlResult(name, options.database, sql, toErrorResult(error, t('执行查询失败')), duration, 'query')
  } finally {
    if (requestId) {
      runningQueries.delete(requestId)
    }
    if (session && shouldRelease) {
      session.release()
    }
  }
}

export async function executeQuery(name, sql, params: any[] = [], options: any = {}) {
  let conn = null
  let shouldRelease = false
  const requestId = options.requestId
  const startedAt = Date.now()

  try {
    const entry = getEntry(name)
    const blocked = readOnlyBlock(entry, sql)
    if (blocked) {
      return auditSqlResult(
        name,
        options.database,
        sql,
        { success: false, error: blocked, readonlyBlocked: true },
        0,
        'query'
      )
    }

    if (engineOf(entry) !== 'mysql') {
      return executeEngineQuery(entry, name, sql, params, options, startedAt)
    }

    const tx = transactions.get(name)
    const autoLimit = options.autoLimit === true
    const limit = Math.min(MAX_LIMIT, Math.max(1, Number(options.limit) || DEFAULT_LIMIT))
    const finalSql = autoLimit ? addLimitToQuery(sql, limit) : sql
    const dbConfig = getConfig().database
    const timeout = resolveSqlTimeout(entry.config, finalSql, options.timeout ?? dbConfig.query_timeout)
    const autoReconnect = dbConfig.auto_reconnect !== false
    let reconnected = false

    for (let attempt = 0; ; attempt += 1) {
      try {
        if (tx) {
          conn = tx.conn
        } else {
          conn = await entry.pool.getConnection()
          shouldRelease = true
          if (options.database) {
            await conn.query(`USE ${quoteIdentifier(options.database)}`)
          }
        }

        if (requestId) {
          runningQueries.set(requestId, { name, threadId: conn.threadId })
        }

        const [rows, fields] = await runQuery(conn, finalSql, params, timeout)
        const duration = Date.now() - startedAt

        log.info(`执行查询成功: ${name}, 耗时: ${duration}ms`)

        const result: any = normalizeResult(rows, fields, duration)
        if (reconnected) result.reconnected = true
        emitQueryEvent(name, options.database, sql, result, duration)
        return auditSqlResult(name, options.database, sql, result, duration, 'query')
      } catch (error) {
        if (tx || attempt > 0 || !autoReconnect || !isConnectionLostError(error)) throw error
        log.warn(`连接已断开，尝试自动重连: ${name}`)
        if (requestId) runningQueries.delete(requestId)
        try {
          conn?.destroy()
        } catch {
          // 连接已失效，忽略销毁失败
        }
        conn = null
        reconnected = true
      }
    }
  } catch (error) {
    const duration = Date.now() - startedAt
    if (error.code === 'ER_QUERY_INTERRUPTED') {
      log.warn(`查询已取消: ${name}`)
      return auditSqlResult(
        name,
        options.database,
        sql,
        { success: false, canceled: true, error: t('查询已取消') },
        duration,
        'query'
      )
    }
    log.error('执行查询失败:', error)
    return auditSqlResult(name, options.database, sql, toErrorResult(error, t('执行查询失败')), duration, 'query')
  } finally {
    if (requestId) {
      runningQueries.delete(requestId)
    }
    if (conn && shouldRelease) {
      conn.release()
    }
  }
}

async function executeEngineScript(entry, name, sql, options) {
  const engine = engineOf(entry)
  const statements = splitSqlStatements(sql)
  const results: any[] = []
  let affectedRows = 0
  let rows: any[] = []
  let fields: any[] = []

  if (engine === 'sqlite') {
    const outcome = await runSqliteScript(entry, options.database, sql)
    const capped = capResultRows(outcome.rows)
    return {
      results: outcome.results,
      statementCount: outcome.statementCount,
      rows: capped.rows,
      fields: outcome.fields,
      affectedRows: outcome.affectedRows,
      truncated: capped.truncated
    }
  }

  const tx = transactions.get(name)
  const session = tx || (await openEngineSession(entry, options.database))
  try {
    for (const statement of statements) {
      const timeout = resolveSqlTimeout(entry.config, statement, options.timeout ?? getConfig().database.query_timeout)
      const { raw, fields: statementFields } = await queryEngineSession(session, statement, [], timeout)
      const result = normalizeResult(raw, statementFields, 0)
      results.push(result)
      if (result.isSelect) {
        rows = result.rows
        fields = result.fields
      } else {
        affectedRows += result.affectedRows || 0
      }
    }
  } finally {
    if (!tx) session.release()
  }

  return {
    results,
    statementCount: statements.length,
    rows,
    fields,
    affectedRows,
    truncated: results.some((result) => result.truncated === true)
  }
}

export async function executeScript(name, sql, options: any = {}) {
  const startedAt = Date.now()

  try {
    const entry = getEntry(name)
    const blocked = readOnlyBlock(entry, sql)
    if (blocked) {
      return auditSqlResult(
        name,
        options.database,
        sql,
        { success: false, error: blocked, readonlyBlocked: true },
        0,
        'script'
      )
    }

    const outcome = await executeEngineScript(entry, name, sql, options)
    const duration = Date.now() - startedAt
    log.info(`执行脚本成功: ${name} (${entry.engine}), 语句: ${outcome.statementCount}, 耗时: ${duration}ms`)
    const result: any = {
      success: true,
      duration,
      statementCount: outcome.statementCount,
      rows: outcome.rows,
      fields: outcome.fields,
      rowCount: outcome.rows.length,
      affectedRows: outcome.affectedRows,
      isSelect: outcome.rows.length > 0,
      ...(outcome.truncated ? { truncated: true } : {})
    }
    return auditSqlResult(name, options.database, sql, result, duration, 'script')
  } catch (error) {
    log.error('执行脚本失败:', error)
    return auditSqlResult(
      name,
      options.database,
      sql,
      toErrorResult(error, t('执行脚本失败')),
      Date.now() - startedAt,
      'script'
    )
  }
}

export async function cancelQuery(name, requestId) {
  try {
    const entry = getEntry(name)
    const item = runningQueries.get(requestId)
    if (!item) {
      return { success: false, error: t('查询已结束或不存在') }
    }

    if (engineOf(entry) === 'postgres') {
      const pid = Number(item.backendPid)
      if (!Number.isInteger(pid) || pid <= 0) {
        return { success: false, error: t('无法获取查询线程') }
      }
      await cancelPostgresQuery(entry, pid)
      log.info(`已请求取消查询: ${name}, pid: ${pid}`)
      return { success: true, message: t('已发送取消请求') }
    }

    if (engineOf(entry) === 'sqlite') {
      return { success: false, error: t('当前数据库引擎暂不支持该功能') }
    }

    if (engineOf(entry) !== 'mysql') {
      return { success: false, error: t('当前数据库引擎暂不支持该功能') }
    }

    const threadId = Number(item.threadId)
    if (!Number.isInteger(threadId) || threadId <= 0) {
      return { success: false, error: t('无法获取查询线程') }
    }

    await entry.pool.query(`KILL QUERY ${threadId}`)
    log.info(`已请求取消查询: ${name}, thread: ${threadId}`)
    return { success: true, message: t('已发送取消请求') }
  } catch (error) {
    log.error('取消查询失败:', error)
    return { success: false, error: error.message || t('取消查询失败') }
  }
}

export async function explainQuery(name, database, sql) {
  let conn = null
  try {
    const trimmed = String(sql || '')
      .trim()
      .replace(/;\s*$/, '')
    if (!/^\s*(SELECT|INSERT|UPDATE|DELETE|REPLACE|WITH)\b/i.test(trimmed)) {
      throw new Error(t('仅支持对 SELECT/INSERT/UPDATE/DELETE 语句查看执行计划'))
    }

    const entry = getEntry(name)
    if (engineOf(entry) === 'postgres') {
      return await explainPostgresQuery(entry, database, trimmed)
    }
    if (engineOf(entry) === 'sqlite') {
      return explainSqliteQuery(entry, database, trimmed)
    }
    if (engineOf(entry) !== 'mysql') {
      return { success: false, error: t('当前数据库引擎暂不支持该功能') }
    }

    conn = await entry.pool.getConnection()
    if (database) {
      await conn.query(`USE ${quoteIdentifier(database)}`)
    }

    const [rows] = await conn.query(`EXPLAIN ${trimmed}`)

    let json = null
    try {
      const [jsonRows] = await conn.query(`EXPLAIN FORMAT=JSON ${trimmed}`)
      const raw = jsonRows[0]?.EXPLAIN
      if (raw) {
        json = typeof raw === 'string' ? JSON.parse(raw) : raw
      }
    } catch {
      // JSON 计划在旧版本可能不可用，忽略
    }

    return { success: true, rows, json }
  } catch (error) {
    log.error('获取执行计划失败:', error)
    return toErrorResult(error, t('获取执行计划失败'))
  } finally {
    conn?.release()
  }
}
