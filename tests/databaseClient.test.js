import { describe, expect, it } from 'vitest'
import {
  DATABASE_AUDIT_MAX_MBS,
  DATABASE_EXPORT_ROWS,
  DATABASE_HISTORY_LIMITS,
  DATABASE_PAGE_SIZES,
  DATABASE_QUERY_LIMITS,
  DATABASE_QUERY_TIMEOUTS,
  DATABASE_REFRESH_INTERVALS,
  DATABASE_RESULT_ROW_LIMIT,
  DATABASE_TRANSFER_BATCH_SIZES,
  capResultRows,
  DEFAULT_DATABASE_AUDIT_MAX_MB,
  DEFAULT_DATABASE_EXPORT_ROWS,
  DEFAULT_DATABASE_HISTORY_LIMIT,
  DEFAULT_DATABASE_PAGE_SIZE,
  DEFAULT_DATABASE_QUERY_LIMIT,
  DEFAULT_DATABASE_QUERY_TIMEOUT,
  DEFAULT_DATABASE_REFRESH_INTERVAL,
  DEFAULT_DATABASE_TRANSFER_BATCH_SIZE,
  normalizeDatabaseAuditMaxMb,
  normalizeDatabaseExportRows,
  DATABASE_NULL_TEXTS,
  DATABASE_DATE_FORMATS,
  DATABASE_ROW_DENSITIES,
  DATABASE_EXPORT_DELIMITERS,
  DATABASE_EXPORT_ENCODINGS,
  DATABASE_IMPORT_ENCODINGS,
  normalizeDatabaseNullText,
  normalizeDatabaseDateFormat,
  normalizeDatabaseRowDensity,
  normalizeDatabaseExportDelimiter,
  normalizeDatabaseExportEncoding,
  normalizeDatabaseImportEncoding,
  normalizeDatabasePageSize,
  normalizeDatabaseQueryLimit,
  normalizeDatabaseQueryTimeout,
  normalizeDatabaseRefreshInterval,
  normalizeDatabaseTransferBatchSize,
  normalizeDatabaseHistoryLimit,
  normalizeDatabaseClientSettings
} from '../src/shared/databaseClient.js'

describe('database client settings', () => {
  it('accepts only supported page sizes', () => {
    expect(DATABASE_PAGE_SIZES).toEqual([50, 100, 200, 500])
    expect(normalizeDatabasePageSize(200)).toBe(200)
    expect(normalizeDatabasePageSize('50')).toBe(50)
    expect(normalizeDatabasePageSize(123)).toBe(DEFAULT_DATABASE_PAGE_SIZE)
    expect(normalizeDatabasePageSize(undefined)).toBe(DEFAULT_DATABASE_PAGE_SIZE)
  })

  it('accepts disabling auto refresh with 0', () => {
    expect(DATABASE_REFRESH_INTERVALS).toEqual([0, 2, 5, 10])
    expect(normalizeDatabaseRefreshInterval(0)).toBe(0)
    expect(normalizeDatabaseRefreshInterval('10')).toBe(10)
    expect(normalizeDatabaseRefreshInterval(3)).toBe(DEFAULT_DATABASE_REFRESH_INTERVAL)
    expect(normalizeDatabaseRefreshInterval(null)).toBe(DEFAULT_DATABASE_REFRESH_INTERVAL)
  })

  it('normalizes a grouped payload', () => {
    expect(
      normalizeDatabaseClientSettings({ pageSize: 500, refreshInterval: 0, transferBatchSize: 2000, historyLimit: 50 })
    ).toEqual({
      pageSize: 500,
      refreshInterval: 0,
      transferBatchSize: 2000,
      historyLimit: 50
    })
    expect(normalizeDatabaseClientSettings(null)).toEqual({
      pageSize: DEFAULT_DATABASE_PAGE_SIZE,
      refreshInterval: DEFAULT_DATABASE_REFRESH_INTERVAL,
      transferBatchSize: DEFAULT_DATABASE_TRANSFER_BATCH_SIZE,
      historyLimit: DEFAULT_DATABASE_HISTORY_LIMIT
    })
  })

  it('accepts only supported transfer batch sizes', () => {
    expect(DATABASE_TRANSFER_BATCH_SIZES).toEqual([100, 500, 1000, 2000, 5000])
    expect(normalizeDatabaseTransferBatchSize(500)).toBe(500)
    expect(normalizeDatabaseTransferBatchSize('2000')).toBe(2000)
    expect(normalizeDatabaseTransferBatchSize(1)).toBe(DEFAULT_DATABASE_TRANSFER_BATCH_SIZE)
    expect(normalizeDatabaseTransferBatchSize(null)).toBe(DEFAULT_DATABASE_TRANSFER_BATCH_SIZE)
  })

  it('accepts only supported history limits', () => {
    expect(DATABASE_HISTORY_LIMITS).toEqual([50, 100, 200, 500])
    expect(normalizeDatabaseHistoryLimit(100)).toBe(100)
    expect(normalizeDatabaseHistoryLimit('500')).toBe(500)
    expect(normalizeDatabaseHistoryLimit(0)).toBe(DEFAULT_DATABASE_HISTORY_LIMIT)
    expect(normalizeDatabaseHistoryLimit('')).toBe(DEFAULT_DATABASE_HISTORY_LIMIT)
  })

  it('accepts only supported query timeouts and auto limit rows', () => {
    expect(DATABASE_QUERY_TIMEOUTS).toEqual([0, 30, 60, 120, 300])
    expect(normalizeDatabaseQueryTimeout(60)).toBe(60)
    expect(normalizeDatabaseQueryTimeout('300')).toBe(300)
    expect(normalizeDatabaseQueryTimeout(45)).toBe(DEFAULT_DATABASE_QUERY_TIMEOUT)
    expect(normalizeDatabaseQueryTimeout('')).toBe(DEFAULT_DATABASE_QUERY_TIMEOUT)
    expect(DATABASE_QUERY_LIMITS).toEqual([100, 500, 1000, 2000, 5000, 10000])
    expect(normalizeDatabaseQueryLimit(2000)).toBe(2000)
    expect(normalizeDatabaseQueryLimit('5000')).toBe(5000)
    expect(normalizeDatabaseQueryLimit(1001)).toBe(DEFAULT_DATABASE_QUERY_LIMIT)
  })

  it('accepts only supported export rows and audit sizes', () => {
    expect(DATABASE_EXPORT_ROWS).toEqual([10000, 100000, 500000, 1000000])
    expect(normalizeDatabaseExportRows(500000)).toBe(500000)
    expect(normalizeDatabaseExportRows('10000')).toBe(10000)
    expect(normalizeDatabaseExportRows(20000)).toBe(DEFAULT_DATABASE_EXPORT_ROWS)
    expect(DATABASE_AUDIT_MAX_MBS).toEqual([1, 2, 5, 10, 20])
    expect(normalizeDatabaseAuditMaxMb(10)).toBe(10)
    expect(normalizeDatabaseAuditMaxMb('20')).toBe(20)
    expect(normalizeDatabaseAuditMaxMb(3)).toBe(DEFAULT_DATABASE_AUDIT_MAX_MB)
  })

  it('normalizes display preferences', () => {
    expect(DATABASE_NULL_TEXTS).toEqual(['NULL', 'blank', 'dash'])
    expect(normalizeDatabaseNullText('dash')).toBe('dash')
    expect(normalizeDatabaseNullText('empty')).toBe('NULL')
    expect(DATABASE_DATE_FORMATS).toEqual(['standard', 'date', 'local'])
    expect(normalizeDatabaseDateFormat('local')).toBe('local')
    expect(normalizeDatabaseDateFormat(undefined)).toBe('standard')
    expect(DATABASE_ROW_DENSITIES).toEqual(['comfortable', 'compact'])
    expect(normalizeDatabaseRowDensity('compact')).toBe('compact')
    expect(normalizeDatabaseRowDensity('tight')).toBe('comfortable')
  })

  it('normalizes import and export options', () => {
    expect(DATABASE_EXPORT_DELIMITERS).toEqual([',', ';', '\t', '|'])
    expect(normalizeDatabaseExportDelimiter(';')).toBe(';')
    expect(normalizeDatabaseExportDelimiter(':')).toBe(',')
    expect(DATABASE_EXPORT_ENCODINGS).toEqual(['utf8', 'utf8bom'])
    expect(normalizeDatabaseExportEncoding('utf8bom')).toBe('utf8bom')
    expect(normalizeDatabaseExportEncoding('gbk')).toBe('utf8')
    expect(DATABASE_IMPORT_ENCODINGS).toEqual(['auto', 'utf8', 'utf16le'])
    expect(normalizeDatabaseImportEncoding('utf16le')).toBe('utf16le')
    expect(normalizeDatabaseImportEncoding('latin1')).toBe('auto')
  })

  it('caps oversized result sets and flags truncation', () => {
    const rows = Array.from({ length: 5 }, (_, index) => ({ id: index }))

    expect(capResultRows(rows, 10)).toEqual({ rows, truncated: false, fetchedRows: 5 })

    const capped = capResultRows(rows, 3)
    expect(capped.truncated).toBe(true)
    expect(capped.fetchedRows).toBe(5)
    expect(capped.rows).toHaveLength(3)
    expect(capped.rows[2]).toEqual({ id: 2 })

    expect(DATABASE_RESULT_ROW_LIMIT).toBeGreaterThan(10000)
    expect(capResultRows([], DATABASE_RESULT_ROW_LIMIT)).toEqual({ rows: [], truncated: false, fetchedRows: 0 })
    expect(capResultRows(null).truncated).toBe(false)
  })
})
