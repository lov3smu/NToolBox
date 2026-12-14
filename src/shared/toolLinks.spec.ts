import { describe, expect, it } from 'vitest'
import {
  TOOL_DRAFT_MAX_LENGTH,
  buildToolGuide,
  buildToolPageLink,
  normalizeToolGuide,
  parseToolPageDraft,
  sanitizeToolDraft
} from './toolLinks'

describe('toolLinks', () => {
  it('sanitizes drafts per page and never keeps passwords', () => {
    expect(
      sanitizeToolDraft('database', {
        engine: 'postgres',
        name: ' pg-ro ',
        host: 'db.internal',
        port: '5432',
        user: 'reader',
        database: 'shop',
        password: 'secret',
        readOnly: true,
        ssh: {
          enabled: true,
          host: 'jump.internal',
          port: 2222,
          user: 'ops',
          keyPath: '/home/me/.ssh/id',
          password: 'x'
        }
      })
    ).toEqual({
      engine: 'postgres',
      name: 'pg-ro',
      host: 'db.internal',
      port: 5432,
      user: 'reader',
      database: 'shop',
      readOnly: true,
      ssh: { enabled: true, host: 'jump.internal', port: 2222, user: 'ops', keyPath: '/home/me/.ssh/id' }
    })
    expect(sanitizeToolDraft('database', { engine: 'oracle', port: 99999 })).toBeNull()
    expect(
      sanitizeToolDraft('http', { method: 'post', url: 'https://api.test', headersText: 'A: 1', password: 'x' })
    ).toEqual({
      method: 'POST',
      url: 'https://api.test',
      headersText: 'A: 1'
    })
    expect(
      sanitizeToolDraft('redis', { host: '127.0.0.1', port: 6379, db: 3, tls: { enabled: true, verify: false } })
    ).toEqual({
      host: '127.0.0.1',
      port: 6379,
      db: 3,
      tls: { enabled: true, verify: false }
    })
    expect(sanitizeToolDraft('unknown', { a: 1 })).toBeNull()
    expect(sanitizeToolDraft('http', 123)).toBeNull()
  })

  it('builds and parses draft deep links within limits', () => {
    const link = buildToolPageLink('http', { method: 'GET', url: 'https://api.test/users', name: '列表' })
    expect(link.startsWith('/http-client?draft=')).toBe(true)
    const draftParam = decodeURIComponent(link.split('draft=')[1])
    expect(parseToolPageDraft('http', draftParam)).toEqual({
      method: 'GET',
      url: 'https://api.test/users',
      name: '列表'
    })
    expect(buildToolPageLink('database', { name: 'pg' })).toBe('/database?draft=%7B%22name%22%3A%22pg%22%7D')
    expect(buildToolPageLink('nope', {})).toBe('')
    expect(buildToolPageLink('http', { url: 'https://api.test', body: 'x'.repeat(5000) })).toBe('/http-client')
    expect(parseToolPageDraft('http', 'not-json')).toBeNull()
    expect(parseToolPageDraft('http', 'x'.repeat(TOOL_DRAFT_MAX_LENGTH + 1))).toBeNull()
  })

  it('builds guides and normalizes untrusted guide metadata', () => {
    expect(buildToolGuide('database', { name: 'pg' }, '打开数据库页新建连接')).toMatchObject({
      page: 'database',
      label: '打开数据库页新建连接'
    })
    expect(buildToolGuide('redis', {}).label).toBe('打开 Redis 连接配置')
    expect(buildToolGuide('nope', {})).toBeNull()

    expect(normalizeToolGuide({ page: 'http', path: '/http-client?draft=1', label: ' 配置 ' })).toEqual({
      page: 'http',
      path: '/http-client?draft=1',
      label: '配置'
    })
    expect(normalizeToolGuide({ path: '//evil.test', label: 'x' })).toBeNull()
    expect(normalizeToolGuide({ page: 'unknown', path: '/settings' })).toEqual({
      page: '',
      path: '/settings',
      label: '打开工具页配置'
    })
    expect(normalizeToolGuide(null)).toBeNull()
  })
})
