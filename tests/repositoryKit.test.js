import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import {
  appStateStatement,
  clampLimit,
  countRows,
  createStorageWriter,
  createWriteQueue,
  escapeLike,
  getAppStateValue,
  insertStatement,
  makeId,
  normalizeOffset,
  parseJsonObject,
  queryPage,
  resolvePage,
  retentionStatement,
  setAppStateValue
} from '../src/main/services/sqlite/repositoryKit.js'

const mocks = vi.hoisted(() => ({ getStorage: vi.fn() }))

vi.mock('../src/main/services/sqlite/index.js', () => ({ getStorage: mocks.getStorage }))

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function fakeDb({ count = 0, rows = [], value = null } = {}) {
  const calls = []
  return {
    calls,
    async get(sql, params = []) {
      calls.push({ type: 'get', sql, params })
      return sql.includes('COUNT(') ? { total: count } : { value }
    },
    async all(sql, params = []) {
      calls.push({ type: 'all', sql, params })
      return rows
    },
    async run(sql, params = []) {
      calls.push({ type: 'run', sql, params })
      return { changes: 0, lastInsertRowid: 0 }
    }
  }
}

const compact = (sql) => sql.replace(/\s+/g, ' ').trim()

describe('repositoryKit 分页与标识', () => {
  it('clampLimit 按 fallback 与上限收敛', () => {
    expect(clampLimit(undefined, 60, 200)).toBe(60)
    expect(clampLimit('', 60, 200)).toBe(60)
    expect(clampLimit(0, 60, 200)).toBe(60)
    expect(clampLimit(-5, 60, 200)).toBe(60)
    expect(clampLimit('12.9', 60, 200)).toBe(12)
    expect(clampLimit(500, 60, 200)).toBe(200)
  })

  it('normalizeOffset 与 resolvePage 归一化分页参数', () => {
    expect(normalizeOffset(undefined)).toBe(0)
    expect(normalizeOffset(-3)).toBe(0)
    expect(normalizeOffset('7.8')).toBe(7)
    expect(resolvePage(undefined, undefined, 40, 200)).toEqual({ size: 40, start: 0 })
    expect(resolvePage(500, '10', 40, 200)).toEqual({ size: 200, start: 10 })
  })

  it('makeId 带前缀且互不相同', () => {
    const ids = new Set(Array.from({ length: 20 }, () => makeId('ntf')))
    expect(ids.size).toBe(20)
    for (const id of ids) expect(id.startsWith('ntf_')).toBe(true)
  })
})

describe('repositoryKit 行数据工具', () => {
  it('parseJsonObject 容错并支持自定义兜底', () => {
    expect(parseJsonObject('{"a":1}')).toEqual({ a: 1 })
    expect(parseJsonObject('[1,2]')).toEqual([1, 2])
    expect(parseJsonObject('broken')).toEqual({})
    expect(parseJsonObject('42')).toEqual({})
    expect(parseJsonObject('null')).toEqual({})
    expect(parseJsonObject('broken', null)).toBe(null)
    expect(parseJsonObject('{"a":1}', null)).toEqual({ a: 1 })
  })

  it('escapeLike 转义通配符与反斜杠', () => {
    expect(escapeLike('50%_a\\b')).toBe('50\\%\\_a\\\\b')
    expect(escapeLike('plain')).toBe('plain')
  })
})

describe('repositoryKit 查询辅助', () => {
  it('countRows 生成 COUNT 查询', async () => {
    const db = fakeDb({ count: 9 })
    expect(await countRows(db, 'drafts', 'WHERE kind = ?', ['markdown'])).toBe(9)
    expect(compact(db.calls[0].sql)).toBe('SELECT COUNT(*) AS total FROM drafts WHERE kind = ?')
    expect(db.calls[0].params).toEqual(['markdown'])
  })

  it('queryPage 并行执行计数与分页并映射行', async () => {
    const db = fakeDb({ count: 5, rows: [{ id: 'b' }, { id: 'c' }] })
    const page = await queryPage(db, {
      table: 'drafts',
      where: 'WHERE kind = ?',
      params: ['markdown'],
      orderBy: 'updated_at DESC, id DESC',
      size: 2,
      start: 2,
      mapRow: (row) => row.id
    })
    expect(page).toEqual({ items: ['b', 'c'], total: 5, hasMore: true })
    const listCall = db.calls.find((call) => call.type === 'all')
    expect(compact(listCall.sql)).toBe(
      'SELECT * FROM drafts WHERE kind = ? ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?'
    )
    expect(listCall.params).toEqual(['markdown', 2, 2])
  })

  it('queryPage 在最后一页返回 hasMore=false', async () => {
    const db = fakeDb({ count: 4, rows: [{ id: 'd' }] })
    const page = await queryPage(db, {
      table: 'image_uploads',
      orderBy: 'uploaded_at DESC, id DESC',
      size: 3,
      start: 3
    })
    expect(page).toEqual({ items: [{ id: 'd' }], total: 4, hasMore: false })
  })
})

describe('repositoryKit 写入语句', () => {
  const columns = ['id', 'name', 'updated_at']

  it('insertStatement 生成普通插入', () => {
    const statement = insertStatement('demo', { id: 'a', name: 'n', updated_at: 1 }, columns)
    expect(statement.type).toBe('run')
    expect(compact(statement.sql)).toBe('INSERT INTO demo (id, name, updated_at) VALUES (?, ?, ?)')
    expect(statement.params).toEqual(['a', 'n', 1])
  })

  it('insertStatement 支持 ignore / replace 模式', () => {
    expect(compact(insertStatement('demo', { id: 'a' }, ['id'], { mode: 'ignore' }).sql)).toBe(
      'INSERT OR IGNORE INTO demo (id) VALUES (?)'
    )
    expect(compact(insertStatement('demo', { id: 'a' }, ['id'], { mode: 'replace' }).sql)).toBe(
      'INSERT OR REPLACE INTO demo (id) VALUES (?)'
    )
  })

  it('insertStatement 单键 upsert 自动排除冲突列', () => {
    const statement = insertStatement('demo', { id: 'a', name: 'n', updated_at: 1 }, columns, { conflict: 'id' })
    expect(compact(statement.sql)).toBe(
      'INSERT INTO demo (id, name, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at'
    )
  })

  it('insertStatement 支持复合冲突键与自定义更新列', () => {
    const statement = insertStatement('drafts', { kind: 'k', id: 'a', title: 't', updated_at: 1 }, [
      'kind',
      'id',
      'title',
      'updated_at'
    ], { conflict: ['kind', 'id'], update: ['title', 'updated_at'] })
    expect(compact(statement.sql)).toBe(
      'INSERT INTO drafts (kind, id, title, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(kind, id) DO UPDATE SET title = excluded.title, updated_at = excluded.updated_at'
    )
    expect(statement.params).toEqual(['k', 'a', 't', 1])
  })

  it('retentionStatement 生成保留裁剪语句', () => {
    const plain = retentionStatement('image_uploads', { orderBy: 'uploaded_at DESC, id DESC', limit: 200 })
    expect(compact(plain.sql)).toBe(
      'DELETE FROM image_uploads WHERE id NOT IN ( SELECT id FROM image_uploads ORDER BY uploaded_at DESC, id DESC LIMIT ? )'
    )
    expect(plain.params).toEqual([200])
  })

  it('retentionStatement 支持内外同过滤与仅外层过滤', () => {
    const scoped = retentionStatement('drafts', {
      orderBy: 'updated_at DESC, id DESC',
      filter: 'kind = ?',
      filterParams: ['markdown'],
      limit: 3
    })
    expect(compact(scoped.sql)).toBe(
      'DELETE FROM drafts WHERE kind = ? AND id NOT IN ( SELECT id FROM drafts WHERE kind = ? ORDER BY updated_at DESC, id DESC LIMIT ? )'
    )
    expect(scoped.params).toEqual(['markdown', 'markdown', 3])

    const outerOnly = retentionStatement('automation_runs', {
      orderBy: 'created_at DESC',
      filter: "status IN ('success', 'error')",
      innerFilter: '',
      limit: 500
    })
    expect(compact(outerOnly.sql)).toBe(
      "DELETE FROM automation_runs WHERE status IN ('success', 'error') AND id NOT IN ( SELECT id FROM automation_runs ORDER BY created_at DESC LIMIT ? )"
    )
    expect(outerOnly.params).toEqual([500])
  })
})

describe('repositoryKit app_state', () => {
  it('appStateStatement 生成 upsert', () => {
    const statement = appStateStatement('clipboard.paused', '1', 123)
    expect(compact(statement.sql)).toBe(
      'INSERT INTO app_state (id, key, value, created_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
    )
    expect(statement.params).toEqual(['clipboard.paused', 'clipboard.paused', '1', 123, 123])
  })

  it('getAppStateValue / setAppStateValue 读写 app_state', async () => {
    const db = fakeDb({ value: '1' })
    expect(await getAppStateValue(db, 'clipboard.paused')).toBe('1')
    expect(db.calls[0].params).toEqual(['clipboard.paused'])

    await setAppStateValue(db, 'clipboard.paused', '0', 456)
    const runCall = db.calls.find((call) => call.type === 'run')
    expect(runCall.params).toEqual(['clipboard.paused', 'clipboard.paused', '0', 456, 456])
  })
})

describe('repositoryKit 串行写队列', () => {
  it('按入队顺序执行并在失败后继续', async () => {
    const enqueue = createWriteQueue()
    const order = []
    const first = enqueue(async () => {
      await Promise.resolve()
      order.push('first')
    })
    const failing = enqueue(async () => {
      order.push('failing')
      throw new Error('boom')
    })
    const last = enqueue(async () => {
      order.push('last')
    })
    await expect(failing).rejects.toThrow('boom')
    await Promise.all([first, last])
    expect(order).toEqual(['first', 'failing', 'last'])
  })

  it('createStorageWriter 注入存储实例并串行执行', async () => {
    const db = fakeDb()
    mocks.getStorage.mockResolvedValue(db)
    const write = createStorageWriter()
    const seen = []
    await write(async (storage) => {
      seen.push(storage === db)
    })
    await write(async () => {
      seen.push('second')
    })
    expect(seen).toEqual([true, 'second'])
    expect(mocks.getStorage).toHaveBeenCalled()
  })
})

describe('sqlite 仓储复用约定', () => {
  const sqliteDir = path.join(__dirname, '..', 'src', 'main', 'services', 'sqlite')
  const repositoryFiles = fs
    .readdirSync(sqliteDir)
    .filter((name) => name.endsWith('Repository.js'))
    .map((name) => ({ name, source: fs.readFileSync(path.join(sqliteDir, name), 'utf8') }))

  it('仓储文件全部复用 repositoryKit', () => {
    expect(repositoryFiles.length).toBeGreaterThan(5)
    for (const { name, source } of repositoryFiles) {
      expect(source, name).toContain("from './repositoryKit.js'")
      expect(source, name).not.toMatch(/let writeQueue/)
    }
  })
})
