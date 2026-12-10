import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { isPackaged: false, getPath: () => '/tmp' }
}))

vi.mock('../../utils/index', () => ({
  log: { info: () => {}, warn: () => {}, error: () => {} }
}))

const { resolveConnectionTimeout, resolveSqlTimeout } = await import('./helpers')

describe('resolveConnectionTimeout', () => {
  it('uses the caller timeout when the connection timeout is disabled', () => {
    expect(resolveConnectionTimeout({}, 'read', 15)).toBe(15)
    expect(resolveConnectionTimeout({ writeTimeout: 30 }, 'read', 0)).toBe(0)
    expect(resolveConnectionTimeout(undefined, 'write', 20)).toBe(20)
  })

  it('applies the connection read/write timeout when no caller timeout is set', () => {
    expect(resolveConnectionTimeout({ readTimeout: 30 }, 'read', 0)).toBe(30)
    expect(resolveConnectionTimeout({ writeTimeout: 45 }, 'write', undefined)).toBe(45)
  })

  it('keeps the stricter of caller and connection timeouts', () => {
    expect(resolveConnectionTimeout({ readTimeout: 30 }, 'read', 10)).toBe(10)
    expect(resolveConnectionTimeout({ readTimeout: 10 }, 'read', 30)).toBe(10)
    expect(resolveConnectionTimeout({ readTimeout: 10, writeTimeout: 60 }, 'write', 30)).toBe(30)
  })

  it('ignores invalid or out-of-range values', () => {
    expect(resolveConnectionTimeout({ readTimeout: -5 }, 'read', 15)).toBe(15)
    expect(resolveConnectionTimeout({ readTimeout: 'abc' }, 'read', 15)).toBe(15)
    expect(resolveConnectionTimeout({ readTimeout: 99999 }, 'read', 0)).toBe(3600)
  })
})

describe('resolveSqlTimeout', () => {
  it('classifies statements as read or write', () => {
    const config = { readTimeout: 10, writeTimeout: 60 }
    expect(resolveSqlTimeout(config, 'SELECT * FROM t', 0)).toBe(10)
    expect(resolveSqlTimeout(config, 'select 1', 0)).toBe(10)
    expect(resolveSqlTimeout(config, 'INSERT INTO t VALUES (1)', 0)).toBe(60)
    expect(resolveSqlTimeout(config, '  -- note\nUPDATE t SET a = 1', 0)).toBe(60)
  })
})
