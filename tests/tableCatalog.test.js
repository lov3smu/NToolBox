import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  cascadeDeleteStatements,
  SOFTWARE_TABLE_NAMES,
  TABLE_SPECS,
  truncateTableStatements
} from '../src/main/services/sqlite/tableCatalog.js'

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-table-catalog-'))
process.env.NTB_SQLITE_PATH = path.join(tempRoot, 'ntoolbox.db')

vi.mock('electron', () => ({
  app: { getPath: () => tempRoot }
}))

vi.mock('../src/main/utils/index.js', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

let storage

beforeAll(async () => {
  storage = await import('../src/main/services/sqlite/index.js')
})

afterAll(async () => {
  await storage?.closeStorage()
  fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
})

const SPEC_BY_NAME = Object.fromEntries(TABLE_SPECS.map((spec) => [spec.name, spec]))

describe('SQLite 表目录定义', () => {
  it('表、列、主键、索引与关系自洽', () => {
    const names = TABLE_SPECS.map((spec) => spec.name)
    expect(new Set(names).size).toBe(names.length)
    const indexNames = new Set()
    for (const spec of TABLE_SPECS) {
      expect(spec.columns.length, spec.name).toBeGreaterThan(0)
      expect(new Set(spec.columns).size, spec.name).toBe(spec.columns.length)
      if (spec.kind !== 'fts5') expect(spec.primaryKey.length, spec.name).toBeGreaterThan(0)
      for (const column of spec.primaryKey) expect(spec.columns, spec.name).toContain(column)
      for (const index of spec.indexes) {
        expect(indexNames.has(index.name), index.name).toBe(false)
        indexNames.add(index.name)
        for (const column of index.columns) expect(spec.columns, index.name).toContain(column)
      }
      for (const relation of spec.relations) {
        const target = SPEC_BY_NAME[relation.table]
        expect(target, `${spec.name} -> ${relation.table}`).toBeTruthy()
        expect(target.columns, `${relation.table}.${relation.column}`).toContain(relation.column)
        expect(spec.columns, `${spec.name}.${relation.references}`).toContain(relation.references)
        expect(spec.primaryKey, `${spec.name}.${relation.references}`).toContain(relation.references)
        expect(['cascade', 'none'], `${spec.name} -> ${relation.table}`).toContain(relation.onDelete)
      }
    }
  })

  it('全文索引表只声明列', () => {
    for (const spec of TABLE_SPECS.filter((item) => item.kind === 'fts5')) {
      expect(spec.primaryKey, spec.name).toEqual([])
      expect(spec.indexes, spec.name).toEqual([])
      expect(spec.relations, spec.name).toEqual([])
    }
  })

  it('级联与清空语句由表关系生成', () => {
    expect(cascadeDeleteStatements('chat_sessions', 's1')).toEqual([
      { type: 'run', sql: 'DELETE FROM chat_messages WHERE session_id = ?', params: ['s1'] },
      { type: 'run', sql: 'DELETE FROM chat_messages_fts WHERE session_id = ?', params: ['s1'] },
      { type: 'run', sql: 'DELETE FROM chat_sessions WHERE id = ?', params: ['s1'] }
    ])
    expect(truncateTableStatements('knowledge_files')).toEqual([
      { type: 'run', sql: 'DELETE FROM knowledge_files_fts', params: [] },
      { type: 'run', sql: 'DELETE FROM knowledge_files', params: [] }
    ])
    expect(cascadeDeleteStatements('drafts', 'draft-1')).toEqual([])
    expect(truncateTableStatements('missing_table')).toEqual([])
  })
})

describe('迁移结果与表目录一致', () => {
  let db

  beforeAll(async () => {
    db = await storage.getStorage()
  })

  it('覆盖全部软件表并排除 FTS 影子表', async () => {
    const rows = await db.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    const names = rows.map((row) => row.name).filter((name) => !/^.+_fts_/.test(name))
    expect(names.sort()).toEqual([...SOFTWARE_TABLE_NAMES].sort())
  })

  it('列与主键与迁移结果一致', async () => {
    for (const spec of TABLE_SPECS) {
      const info = await db.all(`PRAGMA table_info(${spec.name})`)
      const columns = info.map((column) => column.name)
      expect(columns.length, spec.name).toBe(spec.columns.length)
      expect(new Set(columns), spec.name).toEqual(new Set(spec.columns))
      const primaryKey = info
        .filter((column) => column.pk > 0)
        .sort((a, b) => a.pk - b.pk)
        .map((column) => column.name)
      expect(primaryKey, spec.name).toEqual(spec.primaryKey)
    }
  })

  it('索引名称、列、唯一性与迁移结果一致', async () => {
    for (const spec of TABLE_SPECS) {
      if (spec.kind === 'fts5') continue
      const declared = new Map(spec.indexes.map((index) => [index.name, index]))
      const indexes = await db.all(`PRAGMA index_list(${spec.name})`)
      for (const index of indexes) {
        if (index.origin !== 'c') continue
        const meta = declared.get(index.name)
        expect(meta, `${spec.name}.${index.name}`).toBeTruthy()
        const columns = (await db.all(`PRAGMA index_info(${index.name})`))
          .sort((a, b) => a.seqno - b.seqno)
          .map((column) => column.name)
        expect(columns, index.name).toEqual(meta.columns)
        expect(Boolean(index.unique), index.name).toBe(Boolean(meta.unique))
        declared.delete(index.name)
      }
      expect([...declared.keys()], spec.name).toEqual([])
    }
  })
})

describe('仓储复用表目录列名', () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url))
  const sqliteDir = path.join(__dirname, '..', 'src', 'main', 'services', 'sqlite')
  const consumers = [
    ...fs
      .readdirSync(sqliteDir)
      .filter((name) => name.endsWith('Repository.js'))
      .map((name) => path.join(sqliteDir, name)),
    path.join(sqliteDir, '..', 'activityEvents.js'),
    path.join(sqliteDir, '..', 'templates', 'emailTemplates.js'),
    path.join(sqliteDir, '..', 'templates', 'sqlTemplates.js')
  ]

  it('列名全部来自 tableCatalog', () => {
    for (const file of consumers) {
      const source = fs.readFileSync(file, 'utf8')
      expect(source, file).toContain('tableCatalog.js')
      expect(source, file).not.toMatch(/const\s+[A-Z][A-Z0-9_]*COLUMNS\s*=\s*\[/)
    }
  })
})
