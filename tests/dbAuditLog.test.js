import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-db-audit-'))
const logDir = path.join(tempRoot, 'logs')
process.env.NTB_SQLITE_PATH = path.join(tempRoot, 'ntoolbox.db')

const configState = {
  config: { database: { operation_log_enabled: true, audit_max_mb: 1 } }
}

vi.mock('electron', () => ({
  app: { getPath: () => tempRoot }
}))

vi.mock('../src/main/utils/index.js', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

vi.mock('../src/main/utils/path.js', () => ({
  getLogDir: () => logDir
}))

vi.mock('../src/main/services/config.js', () => ({
  getConfig: () => configState.config
}))

vi.mock('../src/main/services/i18n.js', () => ({
  t: (key) => key
}))

let storage
let auditRepository
let dbAuditLog

const legacyLine = (time, connection, sql) =>
  JSON.stringify({
    time,
    connection,
    database: 'demo',
    table: 'users',
    action: 'UPDATE',
    sql,
    success: true,
    duration: 8,
    rows: 2,
    source: 'legacy',
    error: '',
    readonlyBlocked: false
  })

beforeAll(async () => {
  fs.mkdirSync(logDir, { recursive: true })
  fs.writeFileSync(
    path.join(logDir, 'database-audit.log'),
    `${legacyLine(1000, 'legacy-a', 'UPDATE users SET a = 1')}\n${legacyLine(2000, 'legacy-b', 'DELETE FROM users')}\n`,
    'utf8'
  )
  storage = await import('../src/main/services/sqlite/index.js')
  auditRepository = await import('../src/main/services/sqlite/auditRepository.js')
  dbAuditLog = await import('../src/main/services/database/dbAuditLog.js')
})

beforeEach(async () => {
  configState.config = { database: { operation_log_enabled: true, audit_max_mb: 1 } }
  await auditRepository.clearAuditRecords()
})

afterAll(async () => {
  await storage?.closeStorage()
  fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
})

describe('database audit log service', () => {
  it('imports legacy log files once and archives them', async () => {
    const first = await dbAuditLog.queryDbOperationLog({ limit: 10 })
    expect(first.success).toBe(true)
    expect(first.entries).toHaveLength(2)
    expect(first.entries.map((entry) => entry.connection)).toEqual(['legacy-b', 'legacy-a'])
    expect(first.entries[0]).toMatchObject({ time: 2000, table: 'users', action: 'UPDATE', success: true, rows: 2 })
    expect(fs.existsSync(path.join(logDir, 'database-audit.log'))).toBe(false)
    expect(fs.existsSync(path.join(logDir, 'database-audit.log.migrated'))).toBe(true)

    const second = await dbAuditLog.queryDbOperationLog({ limit: 10 })
    expect(second.entries).toHaveLength(2)
  })

  it('records operations to SQLite and filters by connection and keyword', async () => {
    await dbAuditLog.recordDbOperation({
      connection: 'mysql-local',
      database: 'shop',
      table: 'orders',
      action: 'insert',
      sql: 'INSERT INTO orders (id) VALUES (1)',
      success: false,
      duration: 15,
      rows: 0,
      source: 'grid',
      error: 'duplicate key',
      readonlyBlocked: true
    })

    const byConnection = await dbAuditLog.queryDbOperationLog({ connection: 'mysql-local' })
    expect(byConnection.entries).toHaveLength(1)
    expect(byConnection.entries[0]).toMatchObject({
      action: 'INSERT',
      database: 'shop',
      table: 'orders',
      success: false,
      error: 'duplicate key',
      readonlyBlocked: true
    })

    const byKeyword = await dbAuditLog.queryDbOperationLog({ keyword: 'orders' })
    expect(byKeyword.entries).toHaveLength(1)
    expect(byKeyword.scanned).toBe(1)

    const miss = await dbAuditLog.queryDbOperationLog({ keyword: 'not-exists' })
    expect(miss.entries).toEqual([])
  })

  it('skips recording when the operation log is disabled', async () => {
    configState.config = { database: { operation_log_enabled: false, audit_max_mb: 1 } }
    await dbAuditLog.recordDbOperation({ connection: 'disabled', sql: 'DELETE FROM users' })
    const result = await dbAuditLog.queryDbOperationLog({ connection: 'disabled' })
    expect(result.entries).toEqual([])
  })

  it('clears rows and legacy files', async () => {
    await dbAuditLog.recordDbOperation({ connection: 'to-clear', sql: 'DROP TABLE users' })
    const cleared = await dbAuditLog.clearDbOperationLog()
    expect(cleared.success).toBe(true)
    expect((await dbAuditLog.queryDbOperationLog({ limit: 10 })).entries).toEqual([])
    expect(fs.existsSync(path.join(logDir, 'database-audit.log.migrated'))).toBe(false)
  })
})
