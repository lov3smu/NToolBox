import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'
import Database from 'better-sqlite3'
import { log } from '../../utils/index'
import { MIGRATIONS } from './schema'
import {
  hasOpenMarker,
  interpretQuickCheck,
  markDatabaseOpen,
  clearDatabaseOpenMarker,
  snapshotCorruptDatabase
} from './startupCheck'
import { createWorkerSource } from './workerSource'

const OPEN_TIMEOUT = 20 * 1000
const REQUEST_TIMEOUT = 30 * 1000

const require = createRequire(import.meta.url)
const SQLITE_MODULE_URL = pathToFileURL(require.resolve('better-sqlite3')).href

function normalizeParams(params: any[] = []) {
  return params.map((value) => {
    if (value === undefined) return null
    if (typeof value === 'boolean') return value ? 1 : 0
    if (value instanceof Date) return value.toISOString()
    return value
  })
}

function trimDbError(error) {
  return String(error?.message || error || 'SQLite 操作失败')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300)
}

function executeInline(db, statement) {
  const type = statement.type || 'run'
  const params = normalizeParams(statement.params)
  if (type === 'exec') {
    db.exec(statement.sql)
    return { type }
  }
  const prepared = db.prepare(statement.sql)
  if (type === 'all') return { type, rows: prepared.all(...params) }
  if (type === 'get') return { type, row: prepared.get(...params) ?? null }
  const result = prepared.run(...params)
  return {
    type,
    changes: Number(result.changes) || 0,
    lastInsertRowid: Number(result.lastInsertRowid) || 0
  }
}

function isDuplicateColumnError(error) {
  return /duplicate column name/i.test(String(error?.message || error || ''))
}

function splitSqlStatements(sql) {
  return String(sql || '')
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean)
    .map((statement) => `${statement};`)
}

function applyPragmas(db) {
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA synchronous = NORMAL')
  db.exec('PRAGMA busy_timeout = 5000')
  db.exec('PRAGMA foreign_keys = ON')
}

// 优先使用 worker_threads 执行 SQL，避免大结果集阻塞主进程；worker 不可用时退回主进程内执行
export class SqliteClient {
  [key: string]: any

  constructor(filePath) {
    this.filePath = filePath
    this.worker = null
    this.inline = null
    this.mode = ''
    this.nextId = 1
    this.pending = new Map<any, any>()
    this.opened = false
    this.opening = null
    this.closed = false
    this.crashChecked = false
  }

  async open() {
    if (this.opened) return
    if (this.opening) return this.opening
    this.opening = this._openInternal().finally(() => {
      this.opening = null
    })
    return this.opening
  }

  async _openInternal() {
    const unclean = !this.crashChecked && hasOpenMarker(this.filePath)
    try {
      const worker = new Worker(createWorkerSource(SQLITE_MODULE_URL), { eval: true })
      this.worker = worker
      worker.on('message', (message) => this._handleMessage(message))
      worker.on('error', (error) => this._handleFatal(error))
      worker.on('exit', (code) => {
        if (this.worker === worker) this._handleFatal(new Error(`SQLite worker 已退出（code=${code}）`))
      })
      await this._send({ op: 'open', path: this.filePath }, OPEN_TIMEOUT)
      this.mode = 'worker'
    } catch (error) {
      log.warn(`SQLite worker 启动失败，回退到主进程内执行：${trimDbError(error)}`)
      this._resetWorker()
      this.inline = new Database(this.filePath)
      applyPragmas(this.inline)
      this.mode = 'inline'
    }
    await this._migrate()
    this.opened = true
    this.crashChecked = true
    if (unclean) await this._verifyAfterCrash()
    markDatabaseOpen(this.filePath)
  }

  async _verifyAfterCrash() {
    let detail: string
    try {
      const response: any = await this._request({ type: 'all', sql: 'PRAGMA quick_check', params: [] }, false)
      const check = interpretQuickCheck(response?.rows || [])
      if (check.ok) {
        log.info('SQLite 上次未正常退出，quick_check 通过')
        return
      }
      detail = check.value || 'unknown'
    } catch (error) {
      detail = trimDbError(error)
    }
    const snapshot = snapshotCorruptDatabase(this.filePath)
    log.error(`SQLite 数据自检未通过（${detail}）${snapshot ? `，已备份至 ${snapshot}` : ''}`)
  }

  _resetWorker() {
    const worker = this.worker
    this.worker = null
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer)
      entry.reject(new Error('SQLite worker 不可用'))
    }
    this.pending.clear()
    if (!worker) return Promise.resolve()
    return worker.terminate().catch(() => {})
  }

  _handleFatal(error) {
    if (this.closed) return
    log.warn(`SQLite worker 异常：${trimDbError(error)}`)
    // 复位已打开状态，下一次请求会重新启动 worker（或回退到内联模式）
    this.opened = false
    this.mode = ''
    void this._resetWorker()
  }

  _handleMessage(message) {
    const entry = this.pending.get(message.id)
    if (!entry) return
    this.pending.delete(message.id)
    clearTimeout(entry.timer)
    if (message.error) entry.reject(new Error(message.error))
    else entry.resolve(message.response)
  }

  _send(op, timeout = REQUEST_TIMEOUT) {
    if (!this.worker) return Promise.reject(new Error('SQLite worker 未连接'))
    const id = this.nextId
    this.nextId += 1
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`SQLite 操作超时：${op.op}`))
      }, timeout)
      this.pending.set(id, { resolve, reject, timer })
      this.worker.postMessage({ ...op, id })
    })
  }

  async _request(statement, ensureOpen = true) {
    if (ensureOpen) await this.open()
    const params = normalizeParams(statement.params)
    if (this.mode === 'inline') return executeInline(this.inline, { ...statement, params })
    const response: any = await this._send({ op: statement.type, sql: statement.sql, params })
    return response?.result || { type: statement.type }
  }

  async all(sql, params = []) {
    return (await this._request({ type: 'all', sql, params })).rows || []
  }

  async get(sql, params = []) {
    return (await this._request({ type: 'get', sql, params })).row || null
  }

  async run(sql, params = []) {
    return await this._request({ type: 'run', sql, params })
  }

  async exec(sql) {
    await this._request({ type: 'exec', sql })
  }

  async transaction(statements) {
    await this.open()
    if (!statements?.length) return []
    if (this.mode === 'inline') {
      this.inline.exec('BEGIN IMMEDIATE')
      try {
        const results = statements.map((statement) => executeInline(this.inline, statement))
        this.inline.exec('COMMIT')
        return results
      } catch (error) {
        try {
          this.inline.exec('ROLLBACK')
        } catch {
          // 事务已由 SQLite 自动回滚
        }
        throw error
      }
    }
    const response = await this._send(
      {
        op: 'transaction',
        statements: statements.map((statement) => ({ ...statement, params: normalizeParams(statement.params) }))
      },
      REQUEST_TIMEOUT
    )
    return (response as any)?.results || []
  }

  async _migrate() {
    const row = await this._request({ type: 'get', sql: 'PRAGMA user_version', params: [] }, false)
    const current = Number(row?.row?.user_version) || 0
    for (let index = current; index < MIGRATIONS.length; index += 1) {
      const sql = MIGRATIONS[index]
      if (!sql) continue
      await this._request({ type: 'exec', sql: 'BEGIN IMMEDIATE', params: [] }, false)
      try {
        await this._request({ type: 'exec', sql, params: [] }, false)
        await this._request({ type: 'exec', sql: `PRAGMA user_version = ${index + 1}`, params: [] }, false)
        await this._request({ type: 'exec', sql: 'COMMIT', params: [] }, false)
      } catch (error) {
        try {
          await this._request({ type: 'exec', sql: 'ROLLBACK', params: [] }, false)
        } catch {
          // 连接失效时事务已由 SQLite 回滚
        }
        if (!isDuplicateColumnError(error)) throw error
        // 旧库可能已手工包含目标列：逐条重放并跳过重复列，使版本号可继续推进
        await this._migrateSkippingDuplicateColumns(sql, index)
      }
    }
  }

  async _migrateSkippingDuplicateColumns(sql, index) {
    const statements = splitSqlStatements(sql)
    await this._request({ type: 'exec', sql: 'BEGIN IMMEDIATE', params: [] }, false)
    try {
      for (const statement of statements) {
        try {
          await this._request({ type: 'exec', sql: statement, params: [] }, false)
        } catch (error) {
          if (!isDuplicateColumnError(error)) throw error
        }
      }
      await this._request({ type: 'exec', sql: `PRAGMA user_version = ${index + 1}`, params: [] }, false)
      await this._request({ type: 'exec', sql: 'COMMIT', params: [] }, false)
    } catch (error) {
      try {
        await this._request({ type: 'exec', sql: 'ROLLBACK', params: [] }, false)
      } catch {
        // 连接失效时事务已由 SQLite 回滚
      }
      throw error
    }
  }

  async close() {
    if (this.closed) return
    this.closed = true
    if (this.worker) {
      try {
        await this._send({ op: 'close' }, 2000)
      } catch {
        // worker 已失效，直接终止
      }
      await this._resetWorker()
    }
    if (this.inline) {
      try {
        this.inline.close()
      } catch {
        // 已关闭
      }
      this.inline = null
    }
    this.opened = false
    clearDatabaseOpenMarker(this.filePath)
  }
}
