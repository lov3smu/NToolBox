import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { t } from '../i18n'
import { getLogDir } from '../../utils/path'
import { log } from '../../utils'
import { getConfig } from '../config'
import {
  clearAuditRecords,
  insertAuditRecord,
  insertAuditRecords,
  listAuditRecords,
  pruneAuditRecords
} from '../sqlite/auditRepository'

const MAX_SQL_LENGTH = 500
const AUDIT_ROWS_PER_MB = 1000
const AUDIT_MIN_ROWS = 200
const LEGACY_FILE = 'database-audit.log'

let legacyMigration = null

function getAuditLogPath() {
  return path.join(getLogDir(), LEGACY_FILE)
}

function trimSql(sql) {
  const value = String(sql || '')
    .replace(/\s+/g, ' ')
    .trim()
  return value.length > MAX_SQL_LENGTH ? `${value.slice(0, MAX_SQL_LENGTH)}…` : value
}

function getAuditRowCap() {
  const maxMb = Math.max(1, Number(getConfig().database.audit_max_mb) || 5)
  return Math.max(AUDIT_MIN_ROWS, Math.round(maxMb * AUDIT_ROWS_PER_MB))
}

function legacyId(line) {
  return `aud_legacy_${crypto.createHash('sha1').update(line).digest('hex').slice(0, 20)}`
}

async function readLegacyRecords(filePath) {
  let text
  try {
    text = await fs.promises.readFile(filePath, 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') log.warn('读取数据库操作日志文件失败:', error.message)
    return []
  }
  const records: any[] = []
  for (const line of text.split('\n')) {
    const value = line.trim()
    if (!value) continue
    let parsed
    try {
      parsed = JSON.parse(value)
    } catch {
      continue
    }
    records.push({
      id: legacyId(value),
      time: Number(parsed.time) || 0,
      connection: parsed.connection,
      database: parsed.database,
      table: parsed.table,
      action: parsed.action,
      sql: parsed.sql,
      success: parsed.success,
      duration: parsed.duration,
      rows: parsed.rows,
      source: parsed.source,
      error: parsed.error,
      readonlyBlocked: parsed.readonlyBlocked
    })
  }
  return records
}

async function migrateLegacyAuditFiles() {
  const currentPath = getAuditLogPath()
  const rotatedPath = `${currentPath}.1`
  if (!fs.existsSync(currentPath) && !fs.existsSync(rotatedPath)) return
  const records = [...(await readLegacyRecords(rotatedPath)), ...(await readLegacyRecords(currentPath))]
  if (records.length > 0) {
    await insertAuditRecords(records)
    await pruneAuditRecords(getAuditRowCap())
  }
  for (const filePath of [currentPath, rotatedPath]) {
    if (!fs.existsSync(filePath)) continue
    const target = `${filePath}.migrated`
    try {
      await fs.promises.rm(target, { force: true })
      await fs.promises.rename(filePath, target)
    } catch (error) {
      log.warn('归档旧数据库操作日志失败:', error.message)
    }
  }
}

function ensureLegacyMigrated() {
  if (!legacyMigration) {
    legacyMigration = migrateLegacyAuditFiles().catch((error) => {
      log.warn('迁移数据库操作日志到 SQLite 失败:', error.message)
    })
  }
  return legacyMigration
}

export function recordDbOperation(entry) {
  if (getConfig().database.operation_log_enabled === false) return Promise.resolve()
  const record = {
    id: '',
    time: Date.now(),
    connection: String(entry.connection || ''),
    database: String(entry.database || ''),
    table: String(entry.table || ''),
    action: String(entry.action || '')
      .toUpperCase()
      .slice(0, 40),
    sql: trimSql(entry.sql),
    success: entry.success !== false,
    duration: Number(entry.duration) || 0,
    rows: Number(entry.rows) || 0,
    source: String(entry.source || ''),
    error: entry.error ? String(entry.error).slice(0, 500) : '',
    readonlyBlocked: entry.readonlyBlocked === true
  }
  return ensureLegacyMigrated()
    .then(() => insertAuditRecord(record, getAuditRowCap()))
    .catch((error) => {
      log.warn('写入数据库操作日志失败:', error.message)
    })
}

export async function queryDbOperationLog(options: any = {}) {
  const limit = Math.min(1000, Math.max(1, Math.floor(Number(options.limit) || 200)))
  const connection = String(options.connection || '').trim()
  const keyword = String(options.keyword || '')
    .trim()
    .toLowerCase()
  try {
    await ensureLegacyMigrated()
    const { entries, scanned } = await listAuditRecords({ limit, connection, keyword })
    return { success: true, entries, scanned }
  } catch (error) {
    log.error('读取数据库操作日志失败:', error)
    return { success: false, error: error.message || t('读取数据库操作日志失败'), entries: [] }
  }
}

export async function clearDbOperationLog() {
  try {
    await clearAuditRecords()
    const currentPath = getAuditLogPath()
    for (const filePath of [currentPath, `${currentPath}.1`, `${currentPath}.migrated`]) {
      await fs.promises.rm(filePath, { force: true })
    }
    return { success: true }
  } catch (error) {
    log.error('清空数据库操作日志失败:', error)
    return { success: false, error: error.message || t('清空数据库操作日志失败') }
  }
}
