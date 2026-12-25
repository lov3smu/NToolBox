import { describe, expect, it, vi } from 'vitest'

vi.mock('../../utils/index', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

const { SqliteClient } = await import('./client')
const { MIGRATIONS } = await import('./schema')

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

  it('遇到重复列时逐条重放并跳过已存在的列，推进版本号', async () => {
    const client = new SqliteClient(':memory:')
    const executed = []
    let failedOnce = false
    client._request = async (request) => {
      const sql = String(request.sql || '')
      executed.push(sql)
      if (sql === 'PRAGMA user_version') return { row: { user_version: 0 } }
      if (sql === MIGRATIONS[2] && !failedOnce) {
        failedOnce = true
        throw new Error('SqliteError: duplicate column name: updated_at')
      }
      if (sql.startsWith('ALTER TABLE chat_messages ADD COLUMN updated_at')) {
        throw new Error('duplicate column name: updated_at')
      }
      return { type: 'exec' }
    }

    await client._migrate()
    expect(executed).toContain(`PRAGMA user_version = ${MIGRATIONS.length}`)
    expect(executed.filter((sql) => sql === 'ROLLBACK')).toHaveLength(1)
    expect(executed.some((sql) => sql.startsWith('UPDATE chat_messages SET updated_at'))).toBe(true)
  })
})
