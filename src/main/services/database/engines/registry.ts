import { normalizeDatabaseEngine } from '../../../../shared/databaseEngines'
import { t } from '../../i18n'
import { runQuery } from '../helpers'
import { getDialect } from './dialect'
import { openJdbcSession, queryJdbcSession } from './jdbc'
import { getPgPool, runPostgresClientQuery } from './postgres'
import { runSqliteQuery } from './sqlite'

async function openMySqlSession(entry, database) {
  const conn = await entry.pool.getConnection()
  if (database) {
    await conn.query(`USE \`${String(database).replace(/`/g, '``')}\``)
  }
  return {
    engine: 'mysql',
    conn,
    pid: conn.threadId,
    database: database || '',
    release: (broken = false) => (broken ? conn.destroy() : conn.release())
  }
}

async function queryMySqlSession(session, sql, params: any[] = [], timeout) {
  const [raw, fields] = await runQuery(session.conn, sql, params, timeout)
  return { raw, fields }
}

async function openPostgresSession(entry, database) {
  const pool = getPgPool(entry, database)
  const client = await pool.connect()
  let pid = 0
  try {
    const result: any = await client.query('SELECT pg_backend_pid() AS pid')
    pid = Number(result.rows[0]?.pid) || 0
  } catch {
    // 取不到后端 PID 时取消查询会回退到失败提示
  }
  return {
    engine: 'postgres',
    client,
    pid,
    database: database || entry.config.database || 'postgres',
    release: (broken = false) => client.release(broken ? new Error(t('连接已断开')) : undefined)
  }
}

async function queryPostgresSession(session, sql, params: any[] = [], timeout) {
  // 无参数时保持原样，避免把 JSONB 的 `?` 运算符误判为占位符
  const text = params.length ? getDialect('postgres').convertPlaceholders(sql) : sql
  const result: any = await runPostgresClientQuery(session.client, text, params, timeout)
  return {
    raw: result.isSelect
      ? result.rows
      : {
          affectedRows: result.affectedRows,
          changedRows: result.changedRows,
          insertId: result.insertId,
          info: result.info
        },
    fields: result.fields
  }
}

async function openSqliteSession(entry, database) {
  return { engine: 'sqlite', entry, database: database || '', release: () => {} }
}

async function querySqliteSession(session, sql, params: any[] = []) {
  const result: any = await runSqliteQuery(session.entry, session.database, sql, params)
  return {
    raw: result.isSelect
      ? result.rows
      : {
          affectedRows: result.affectedRows,
          changedRows: result.changedRows,
          insertId: result.insertId,
          info: result.info
        },
    fields: result.fields
  }
}

const ENGINE_ADAPTERS = Object.freeze({
  mysql: Object.freeze({ openSession: openMySqlSession, querySession: queryMySqlSession }),
  postgres: Object.freeze({ openSession: openPostgresSession, querySession: queryPostgresSession }),
  sqlite: Object.freeze({ openSession: openSqliteSession, querySession: querySqliteSession }),
  jdbc: Object.freeze({ openSession: openJdbcSession, querySession: queryJdbcSession })
})

export function getEngineAdapter(engine) {
  return ENGINE_ADAPTERS[normalizeDatabaseEngine(engine)]
}
