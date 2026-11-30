import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { setConfig } from '../src/main/services/config.js'
import { createConnection, closeConnection } from '../src/main/services/database/index.js'
import { exportTableData, exportTableToFile } from '../src/main/services/database/export.js'

const NAME = 'sqlite-export'
const DATABASE = 'export.sqlite'
let dir = ''
let dbFile = ''

setConfig({ database: { export_default_rows: 100000, operation_log_enabled: false } })

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-export-'))
  dbFile = path.join(dir, DATABASE)
  const db = new DatabaseSync(dbFile)
  db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, city TEXT, age INTEGER)')
  db.exec(`INSERT INTO users (id, name, city, age) VALUES
    (1, '张三', '北京', 30),
    (2, '李四', '上海', 25),
    (3, '王五', '北京', 40),
    (4, '赵六', '深圳', 35)`)
  db.close()
  const created = await createConnection(NAME, { engine: 'sqlite', filePath: dbFile })
  expect(created.success).toBe(true)
})

afterAll(async () => {
  await closeConnection(NAME)
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('表数据导出', () => {
  it('JSON 文件导出是合法数组（首元素不能是分隔符占位值）', async () => {
    const file = path.join(dir, 'users.json')
    const result = await exportTableToFile(NAME, DATABASE, 'users', file, {
      format: 'json',
      filters: [{ field: 'city', operator: '=', value: '北京' }]
    })
    expect(result.success).toBe(true)
    expect(result.rowCount).toBe(2)
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    expect(parsed.map((row) => row.id).sort()).toEqual([1, 3])
  })

  it('剪贴板导出支持分隔符、表头开关与 UTF-8 BOM', async () => {
    const result = await exportTableData(NAME, DATABASE, 'users', {
      format: 'csv',
      delimiter: ';',
      encoding: 'utf8bom',
      sort: [{ field: 'age', order: 'DESC' }]
    })
    expect(result.success).toBe(true)
    expect(result.content.startsWith('\uFEFF')).toBe(true)
    const lines = result.content.replace('\uFEFF', '').split('\n')
    expect(lines[0]).toBe('id;name;city;age')
    expect(lines[1]).toBe('3;王五;北京;40')

    const noHeader = await exportTableData(NAME, DATABASE, 'users', { header: false, maxRows: 1 })
    expect(noHeader.success).toBe(true)
    expect(noHeader.content.split('\n')).toHaveLength(1)
    expect(noHeader.content.startsWith('1,张三')).toBe(true)
  })

  it('行数上限触发截断标记', async () => {
    const result = await exportTableData(NAME, DATABASE, 'users', { maxRows: 2 })
    expect(result.success).toBe(true)
    expect(result.rowCount).toBe(2)
    expect(result.truncated).toBe(true)
  })
})
