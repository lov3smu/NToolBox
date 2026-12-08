import { describe, expect, it, vi } from 'vitest'

vi.mock('../src/main/utils/index.js', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

const { SqliteClient } = await import('../src/main/services/sqlite/client.js')
const { MIGRATIONS } = await import('../src/main/services/sqlite/schema.js')

describe('SqliteClient worker 生命周期', () => {
  it('worker 异常后复位 opened/mode，下一次请求会重新初始化', async () => {
    const client = new SqliteClient(':memory:')
    client.opened = true
    client.mode = 'worker'

    client._handleFatal(new Error('boom'))

    expect(client.opened).toBe(false)
    expect(client.mode).toBe('')
    expect(client.worker).toBeNull()
    await client.close()
  })
})

describe('SqliteClient 迁移事务', () => {
  it('每条迁移独立事务，失败时回滚且不推进版本', async () => {
    const client = new SqliteClient(':memory:')
    const executed = []
    client._request = async (request) => {
      const sql = String(request.sql || '')
      executed.push(sql)
      if (sql === 'PRAGMA user_version') return { row: { user_version: 0 } }
      if (sql === MIGRATIONS[1]) throw new Error('boom')
      return { type: 'exec' }
    }

    await expect(client._migrate()).rejects.toThrow('boom')
    expect(executed).toEqual([
      'PRAGMA user_version',
      'BEGIN IMMEDIATE',
      MIGRATIONS[0],
      'PRAGMA user_version = 1',
      'COMMIT',
      'BEGIN IMMEDIATE',
      MIGRATIONS[1],
      'ROLLBACK'
    ])
  })
})
