import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'

vi.mock('../../utils/index', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

const {
  clearDatabaseOpenMarker,
  hasOpenMarker,
  interpretQuickCheck,
  isMemoryDatabase,
  markDatabaseOpen,
  openMarkerPath,
  snapshotCorruptDatabase
} = await import('./startupCheck')
const { SqliteClient } = await import('./client')

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-sqlite-check-'))

afterAll(() => {
  fs.rmSync(tempRoot, { recursive: true, force: true })
})

describe('SQLite 运行标记', () => {
  it('creates and clears the dirty marker around a database file', () => {
    const dbPath = path.join(tempRoot, 'marker.db')
    fs.writeFileSync(dbPath, '')
    expect(hasOpenMarker(dbPath)).toBe(false)

    markDatabaseOpen(dbPath)
    expect(hasOpenMarker(dbPath)).toBe(true)
    expect(fs.existsSync(openMarkerPath(dbPath))).toBe(true)

    clearDatabaseOpenMarker(dbPath)
    expect(hasOpenMarker(dbPath)).toBe(false)
  })

  it('never marks in-memory databases', () => {
    expect(isMemoryDatabase(':memory:')).toBe(true)
    expect(isMemoryDatabase('file:memdb1?mode=memory')).toBe(true)
    markDatabaseOpen(':memory:')
    expect(hasOpenMarker(':memory:')).toBe(false)
  })
})

describe('quick_check 结果解析', () => {
  it('accepts ok and reports corrupt details', () => {
    expect(interpretQuickCheck([{ quick_check: 'ok' }])).toEqual({ ok: true, value: 'ok' })
    expect(interpretQuickCheck([{ quick_check: 'OK' }])).toEqual({ ok: true, value: 'OK' })
    expect(interpretQuickCheck([{ quick_check: 'database disk image is malformed' }]).ok).toBe(false)
    expect(interpretQuickCheck([]).ok).toBe(false)
  })
})

describe('损坏快照', () => {
  it('copies db, wal and shm files with a corrupt suffix', () => {
    const dbPath = path.join(tempRoot, 'snapshot.db')
    fs.writeFileSync(dbPath, 'db-bytes')
    fs.writeFileSync(`${dbPath}-wal`, 'wal-bytes')
    fs.writeFileSync(`${dbPath}-shm`, 'shm-bytes')

    const snapshot = snapshotCorruptDatabase(dbPath, () => new Date('2026-12-08T10:00:00Z'))

    expect(snapshot).toBe(`${dbPath}.corrupt-2026-12-08T10-00-00-000Z`)
    expect(fs.readFileSync(snapshot, 'utf8')).toBe('db-bytes')
    expect(fs.readFileSync(`${snapshot}-wal`, 'utf8')).toBe('wal-bytes')
    expect(fs.readFileSync(`${snapshot}-shm`, 'utf8')).toBe('shm-bytes')
  })
})

describe('SqliteClient 崩溃自检接线', () => {
  it('marks an open database and clears the marker on close', async () => {
    const dbPath = path.join(tempRoot, 'lifecycle.db')
    const client = new SqliteClient(dbPath)
    await client.open()
    expect(hasOpenMarker(dbPath)).toBe(true)
    await client.close()
    expect(hasOpenMarker(dbPath)).toBe(false)
  })

  it('runs quick_check when the marker survived an unclean shutdown', async () => {
    const dbPath = path.join(tempRoot, 'unclean.db')
    const first = new SqliteClient(dbPath)
    await first.open()
    await first.run('CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)')
    await first.run('INSERT INTO t (v) VALUES (?)', ['kept'])
    markDatabaseOpen(dbPath)

    const second = new SqliteClient(dbPath)
    const requestSpy = vi.spyOn(second, '_request')
    await second.open()
    const checked = requestSpy.mock.calls.some(([statement]) => statement.sql === 'PRAGMA quick_check')
    const rows = await second.all('SELECT v FROM t')
    await second.close()
    await first.close()

    expect(checked).toBe(true)
    expect(rows).toEqual([{ v: 'kept' }])
    expect(fs.readdirSync(tempRoot).some((name) => name.startsWith('unclean.db.corrupt-'))).toBe(false)
  })
})
