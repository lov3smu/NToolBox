import { describe, expect, it, vi } from 'vitest'

vi.mock('../src/main/utils/index.js', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

const { SqliteClient } = await import('../src/main/services/sqlite/client.js')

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
