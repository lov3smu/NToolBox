import { describe, expect, it } from 'vitest'
import { buildCredentialOverview } from '../src/shared/credentialOverview.js'

describe('credential overview', () => {
  it('reports configured credentials per group without exposing values', () => {
    const overview = buildCredentialOverview({
      ai: { keys: { bailian: 'sk-live', deepseek: '', moonshot: 'sk-2' } },
      image_hosting: {
        providers: {
          github: { token: 'ghp_xxx', repo: 'me/images' },
          qiniu: { accessKey: 'ak', secretKey: 'qiniu-secret' }
        }
      },
      network: { proxy: { mode: 'manual', url: 'socks5://user:pass@127.0.0.1:1080' } },
      extensions: {
        mcp_servers: [
          { name: 'weather', env: { API_KEY: 'x', EMPTY: '' }, headers: { Authorization: 'Bearer y' } },
          { name: 'plain', env: {}, headers: {} }
        ]
      },
      database: {
        connections: [
          { name: 'test-db', savePassword: true, password: 'secret' },
          { name: 'no-save', savePassword: false, password: 'secret' },
          { name: 'empty', savePassword: true, password: '' }
        ]
      }
    })

    const group = (id) => overview.groups.find((item) => item.id === id)
    expect(overview.groups.map((item) => item.id)).toEqual([
      'ai',
      'image-hosting',
      'proxy',
      'mcp',
      'database',
      'http',
      'scheduled'
    ])
    expect(group('ai').items.map((item) => item.name)).toEqual(['bailian', 'moonshot'])
    expect(group('image-hosting').items).toEqual([
      { name: 'GitHub', secretCount: 1 },
      { name: '七牛云', secretCount: 2 }
    ])
    expect(group('proxy').items).toHaveLength(1)
    expect(group('mcp').items).toEqual([{ name: 'weather', secretCount: 2 }])
    expect(group('database').items).toEqual([{ name: 'test-db' }])
    expect(overview.total).toBe(7)

    const serialized = JSON.stringify(overview)
    expect(serialized).not.toContain('sk-live')
    expect(serialized).not.toContain('ghp_xxx')
    expect(serialized).not.toContain('user:pass')
    expect(serialized).not.toContain('Bearer y')
    expect(serialized).not.toContain('qiniu-secret')
  })

  it('reports HTTP environment variables and scheduled task credentials', () => {
    const overview = buildCredentialOverview({
      http_environments: [
        { id: 'env-1', name: '开发', variables: { baseUrl: 'http://localhost', apiToken: 'secret', empty: '' } },
        { id: 'env-2', name: '无凭据', variables: { baseUrl: 'https://api.example.com' } },
        { id: 'env-3', name: '空环境', variables: null }
      ],
      scheduled_tasks: [
        {
          id: 'task-1',
          name: '每小时巡检',
          url: 'https://user:pass@example.com/hook',
          headers: 'Authorization: Bearer token\nAccept: application/json'
        },
        { id: 'task-2', name: '纯公开', url: 'https://example.com', headers: 'Accept: text/plain' },
        { id: 'task-3', name: '仅 Cookie', url: '', headers: 'Cookie: a=1' }
      ]
    })

    const group = (id) => overview.groups.find((item) => item.id === id)
    expect(group('http').items).toEqual([{ name: '开发', secretCount: 1 }])
    expect(group('scheduled').items).toEqual([
      { name: '每小时巡检', secretCount: 2 },
      { name: '仅 Cookie', secretCount: 1 }
    ])
    expect(JSON.stringify(overview)).not.toContain('apiToken')
    expect(JSON.stringify(overview)).not.toContain('user:pass')
    expect(JSON.stringify(overview)).not.toContain('Bearer token')
  })

  it('returns empty groups for missing or partial config', () => {
    expect(buildCredentialOverview(null)).toEqual({
      total: 0,
      groups: [
        { id: 'ai', items: [] },
        { id: 'image-hosting', items: [] },
        { id: 'proxy', items: [] },
        { id: 'mcp', items: [] },
        { id: 'database', items: [] },
        { id: 'http', items: [] },
        { id: 'scheduled', items: [] }
      ]
    })

    const overview = buildCredentialOverview({
      ai: { keys: [] },
      image_hosting: { providers: 'invalid' },
      network: { proxy: { url: 'http://proxy.local:8080' } },
      extensions: { mcp_servers: 'invalid' },
      database: { connections: [{ name: 'x' }] }
    })
    expect(overview.total).toBe(0)
    expect(overview.groups.find((item) => item.id === 'proxy').items).toEqual([])
  })
})
