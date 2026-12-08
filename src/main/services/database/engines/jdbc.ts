import { log } from '../../../utils'
import { t } from '../../i18n'
import { JdbcBridgeError, disposeJdbcBridge, openJdbcBridge } from './jdbcBridge'

const KEEP_ALIVE_MIN_INTERVAL = 10

function timeoutMillis(seconds) {
  const value = Number(seconds)
  if (!Number.isFinite(value) || value <= 0) return 0
  return Math.min(3600, Math.floor(value)) * 1000 + 5000
}

function validateJdbcConfig(config) {
  const url = String(config?.jdbcUrl || '').trim()
  if (!url) throw new JdbcBridgeError(t('请输入 JDBC URL'))
  const driverPaths = Array.isArray(config.jdbcDriverPaths) ? config.jdbcDriverPaths : []
  if (!driverPaths.length) throw new JdbcBridgeError(t('请添加至少一个 JDBC 驱动 JAR 文件'))
}

function normalizeJdbcConfig(config: any = {}) {
  return {
    ...config,
    jdbcUrl: String(config.jdbcUrl || '').trim(),
    jdbcDriverClass: String(config.jdbcDriverClass || '').trim(),
    jdbcDriverPaths: (Array.isArray(config.jdbcDriverPaths) ? config.jdbcDriverPaths : [])
      .map((item) => String(item || '').trim())
      .filter(Boolean),
    user: String(config.user || ''),
    password: String(config.password || ''),
    readOnly: config.readOnly === true
  }
}

export function jdbcRequest(entry, action, payload: any = {}, options = {}) {
  if (!entry?.bridge) {
    return Promise.reject(new JdbcBridgeError(t('JDBC 连接未建立或已关闭'), { sqlState: '08003' }))
  }
  return entry.bridge.request(action, payload, options)
}

export async function testJdbcConnection(config) {
  const key = `__test__:${Date.now()}:${Math.random().toString(16).slice(2)}`
  try {
    validateJdbcConfig(config)
    await openJdbcBridge(key, normalizeJdbcConfig(config))
    return { success: true, message: t('连接成功') }
  } catch (error) {
    return { success: false, error: error.message || t('连接失败'), code: error.code }
  } finally {
    disposeJdbcBridge(key)
  }
}

export async function openJdbcConnection(name, config) {
  validateJdbcConfig(config)
  const { instance, info } = await openJdbcBridge(name, normalizeJdbcConfig(config))
  const entry = {
    name,
    engine: 'jdbc',
    config: { ...config },
    bridge: instance,
    info,
    quoteString: String(info?.quoteString || '"'),
    dbKind: String(info?.dbKind || 'default'),
    tableScopes: new Map<any, any>(),
    columnsCache: new Map<any, any>(),
    keepAliveTimer: null
  }

  const keepAliveSeconds = Number(config.keepAliveInterval) || 0
  if (config.enableKeepAlive && keepAliveSeconds >= KEEP_ALIVE_MIN_INTERVAL) {
    entry.keepAliveTimer = setInterval(() => {
      jdbcRequest(entry, 'ping').catch((error) => log.warn(`JDBC keep-alive 失败: ${name}:`, error.message))
    }, keepAliveSeconds * 1000)
    if (typeof entry.keepAliveTimer.unref === 'function') entry.keepAliveTimer.unref()
  }

  return entry
}

export async function closeJdbcConnection(entry) {
  if (entry.keepAliveTimer) {
    clearInterval(entry.keepAliveTimer)
    entry.keepAliveTimer = null
  }
  entry.tableScopes?.clear()
  entry.columnsCache?.clear()
  disposeJdbcBridge(entry.name)
}

export async function beginJdbcTransaction(entry) {
  await jdbcRequest(entry, 'begin')
  return { kind: 'jdbc', engine: 'jdbc', entry, database: entry.config.database || '' }
}

export async function commitJdbcTransaction(tx) {
  await jdbcRequest(tx.entry, 'commit')
}

export async function rollbackJdbcTransaction(tx) {
  await jdbcRequest(tx.entry, 'rollback')
}

export async function openJdbcSession(entry, database) {
  if (!entry.bridge || entry.bridge.disposed || !entry.bridge.child) {
    const { instance, info } = await openJdbcBridge(entry.name, normalizeJdbcConfig(entry.config))
    entry.bridge = instance
    entry.info = info
    entry.quoteString = String(info?.quoteString || '"')
    entry.dbKind = String(info?.dbKind || 'default')
    entry.tableScopes?.clear()
    entry.columnsCache?.clear()
  }
  return { engine: 'jdbc', entry, pid: 0, database: database || '', release: () => {} }
}

function rowsToObjects(columns, rows) {
  const fields = (columns || []).map((column) => ({ name: column.name, columnType: column.columnType || '' }))
  const raw = (rows || []).map((row) => {
    const record: any = {}
    fields.forEach((field, index) => {
      record[field.name] = row[index] === undefined ? null : row[index]
    })
    return record
  })
  return { raw, fields }
}

export async function queryJdbcSession(session, sql, params: any[] = [], timeout) {
  const result: any = await jdbcRequest(
    session.entry,
    'query',
    { sql, params: params.map((value) => (value === undefined ? null : value)) },
    { timeoutMs: timeoutMillis(timeout) }
  )
  if (Array.isArray(result.rows)) {
    return rowsToObjects(result.columns, result.rows)
  }
  const updateCount = Number(result.updateCount) || 0
  return {
    raw: { affectedRows: updateCount, changedRows: updateCount, insertId: 0, info: '' },
    fields: []
  }
}

function rememberScope(entry, tableName, ref, isView) {
  if (!entry.tableScopes || !tableName || !ref) return
  entry.tableScopes.set(tableName, { ref, isView: isView === true })
}

export async function listJdbcDatabases(entry) {
  const result: any = await jdbcRequest(entry, 'databases')
  return Array.isArray(result.names) ? result.names : []
}

export async function listJdbcTables(entry, database) {
  const result: any = await jdbcRequest(entry, 'tables', { database: database || '' })
  const list = Array.isArray(result.tables) ? result.tables : []
  entry.tableScopes?.clear()
  const details = list.map((item) => {
    rememberScope(entry, item.name, item.ref, item.isView)
    return {
      name: item.name,
      type: item.isView ? 'VIEW' : 'BASE TABLE',
      isView: item.isView === true,
      engine: 'JDBC',
      rowCount: null,
      dataLength: 0,
      indexLength: 0,
      collation: '',
      comment: ''
    }
  })
  return { tables: list.map((item) => item.name), details }
}

async function fetchColumns(entry, database, tableName) {
  const key = `${database || ''}|${tableName}`
  const cached = entry.columnsCache?.get(key)
  if (cached && cached.expiresAt > Date.now()) return cached.promise
  const promise = jdbcRequest(entry, 'columns', { database: database || '', table: tableName }).catch((error) => {
    entry.columnsCache?.delete(key)
    throw error
  })
  if (!entry.columnsCache) entry.columnsCache = new Map<any, any>()
  if (entry.columnsCache.size >= 50) entry.columnsCache.clear()
  entry.columnsCache.set(key, { promise, expiresAt: Date.now() + 1000 })
  try {
    const result: any = await promise
    rememberScope(entry, tableName, result.ref, false)
    return result
  } finally {
    const stored = entry.columnsCache?.get(key)
    if (stored && stored.promise === promise) stored.expiresAt = Date.now() + 1000
  }
}

export async function loadJdbcColumns(entry, database, tableName) {
  const result: any = await fetchColumns(entry, database, tableName)
  return Array.isArray(result.columns) ? result.columns : []
}

export async function loadJdbcPrimaryKeys(entry, database, tableName) {
  const result: any = await fetchColumns(entry, database, tableName)
  return Array.isArray(result.primaryKeys) ? result.primaryKeys : []
}

function quoteIdent(entry, value) {
  const quote = String(entry?.quoteString || '"')
  return `${quote}${String(value)
    .split(quote)
    .join(quote + quote)}${quote}`
}

export function jdbcTableRef(entry, database, tableName) {
  const cached = entry?.tableScopes?.get(tableName)
  if (cached?.ref) return cached.ref
  if (!database) return quoteIdent(entry, tableName)
  return `${quoteIdent(entry, database)}.${quoteIdent(entry, tableName)}`
}

export async function queryJdbcTableInfoRow(entry, database, tableName) {
  let meta
  try {
    meta = await jdbcRequest(entry, 'tableMeta', { database: database || '', table: tableName })
  } catch {
    return null
  }
  if (!meta?.name) return null
  rememberScope(entry, meta.name, meta.ref, meta.isView)
  return {
    TABLE_NAME: meta.name,
    TABLE_TYPE: meta.isView ? 'VIEW' : 'BASE TABLE',
    ENGINE: 'JDBC',
    TABLE_ROWS: '',
    TABLE_COMMENT: '',
    CREATE_TIME: '',
    UPDATE_TIME: ''
  }
}

export async function getJdbcTableMeta(entry, database, tableName) {
  const [columns, primaryKeys, info] = await Promise.all([
    loadJdbcColumns(entry, database, tableName),
    loadJdbcPrimaryKeys(entry, database, tableName),
    queryJdbcTableInfoRow(entry, database, tableName)
  ])
  if (!info) throw new Error(t('表不存在'))
  return {
    columns,
    primaryKeys,
    indexes: [],
    foreignKeys: [],
    triggers: [],
    info,
    ddl: '',
    isView: info.TABLE_TYPE === 'VIEW'
  }
}

export function getJdbcObjectDefinition(type) {
  if (!['table', 'view'].includes(type)) return { success: false, error: t('不支持的对象类型') }
  return { success: false, error: t('JDBC 连接暂不支持读取对象定义') }
}

export async function queryJdbcObjects(entry, database, keyword = '') {
  const needle = String(keyword || '').toLowerCase()
  const { details } = await listJdbcTables(entry, database)
  const items: any[] = []
  const tables = details.slice(0, 200)
  for (const table of tables) {
    if (!needle || table.name.toLowerCase().includes(needle)) {
      items.push({
        type: table.isView ? 'view' : 'table',
        name: table.name,
        detail: table.isView ? t('视图') : t('表')
      })
    }
  }
  for (const table of tables) {
    let columns
    try {
      columns = await loadJdbcColumns(entry, database, table.name)
    } catch {
      columns = []
    }
    for (const column of columns) {
      if (needle && !String(column.name).toLowerCase().includes(needle)) continue
      items.push({
        type: 'column',
        name: column.name,
        table: table.name,
        detail: `${table.name} · ${column.columnType || ''}`
      })
      if (items.length >= 600) return { success: true, items }
    }
  }
  return { success: true, items }
}

export function queryJdbcConnectionInfo(entry) {
  const info = entry.info || {}
  const version = [info.productName, info.productVersion].filter(Boolean).join(' ') || 'JDBC'
  return {
    version,
    database: entry.config.database || info.defaultCatalog || info.defaultSchema || '',
    user: entry.config.user || '',
    encoding: ''
  }
}

export function queryJdbcDatabaseInfo(entry, database) {
  return {
    name: database || entry.config.database || entry.info?.defaultCatalog || entry.info?.defaultSchema || '',
    charset: '',
    collation: '',
    size: null
  }
}

export function queryJdbcTableDetails(entry) {
  return Array.from(entry.tableScopes?.entries() || []).map(([name, scope]) => ({
    name,
    rows: null,
    dataSize: 0,
    engine: scope.isView ? 'VIEW' : 'JDBC',
    modified: '',
    comment: ''
  }))
}
