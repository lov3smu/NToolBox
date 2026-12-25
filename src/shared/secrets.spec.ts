import { describe, expect, it } from 'vitest'
import {
  maskConfigForRenderer,
  maskImageHostSettings,
  restoreMaskedDatabaseConnectionPasswords,
  restoreMaskedImageHostSettings,
  restoreMaskedMcpServers,
  restoreMaskedRedisConnectionPasswords,
  SECRET_MASK
} from './secrets'

describe('secret restoration', () => {
  it('masks database and Redis passwords before config reaches the renderer', () => {
    const masked = maskConfigForRenderer({
      database: { connections: [{ name: 'main', host: 'localhost', password: 'db-secret' }] },
      redis: { connections: [{ name: 'cache', host: '127.0.0.1', password: 'redis-secret' }] }
    })
    expect(masked.database.connections[0].password).toBe(SECRET_MASK)
    expect(masked.database.connections[0].host).toBe('localhost')
    expect(masked.redis.connections[0].password).toBe(SECRET_MASK)
    const restored = restoreMaskedDatabaseConnectionPasswords(masked.database.connections, [
      { name: 'main', password: 'db-secret' }
    ])
    expect(restored[0].password).toBe('db-secret')
  })

  it('restores a renamed connection password and drops the rename hint', () => {
    const restored = restoreMaskedDatabaseConnectionPasswords(
      [{ name: 'renamed', previousName: 'old', password: SECRET_MASK }],
      [{ name: 'old', password: 'kept-secret' }]
    )
    expect(restored[0].password).toBe('kept-secret')
    expect(restored[0]).not.toHaveProperty('previousName')
  })

  it('masks custom image-host headers and restores them from local config', () => {
    const masked = maskImageHostSettings({
      providers: { custom: { url: 'https://upload.example.com', headers: '{"Authorization":"Bearer abc"}' } }
    })
    expect(masked.providers.custom.headers).toBe(SECRET_MASK)
    expect(masked.providers.custom.url).toBe('https://upload.example.com')
    const restored = restoreMaskedImageHostSettings(masked, {
      providers: { custom: { headers: '{"Authorization":"Bearer local"}' } }
    })
    expect(restored.providers.custom.headers).toBe('{"Authorization":"Bearer local"}')
  })

  it('restores database and Redis passwords by identity', () => {
    const databases = restoreMaskedDatabaseConnectionPasswords(
      [
        { id: 'c1', name: 'renamed', password: SECRET_MASK },
        { name: 'redis-like', password: SECRET_MASK }
      ],
      [
        { id: 'c1', name: 'local', password: 'db-secret' },
        { name: 'redis-like', password: 'other-secret' }
      ]
    )
    expect(databases.map((connection) => connection.password)).toEqual(['db-secret', 'other-secret'])
    const redis = restoreMaskedRedisConnectionPasswords(
      [{ name: 'cache', password: SECRET_MASK }],
      [{ name: 'cache', password: 'redis-secret' }]
    )
    expect(redis[0].password).toBe('redis-secret')
  })

  it('restores MCP secrets after a connector rename', () => {
    const restored = restoreMaskedMcpServers(
      [
        {
          name: 'renamed',
          previousName: 'old-name',
          type: 'stdio',
          command: 'npx',
          env: { TOKEN: SECRET_MASK, EMPTY: '' },
          headers: { Authorization: SECRET_MASK }
        }
      ],
      [
        {
          name: 'old-name',
          env: { TOKEN: 'secret', EMPTY: 'value' },
          headers: { Authorization: 'Bearer abc' }
        }
      ]
    )
    expect(restored[0].env).toEqual({ TOKEN: 'secret', EMPTY: '' })
    expect(restored[0].headers.Authorization).toBe('Bearer abc')
    expect(restored[0]).not.toHaveProperty('previousName')
  })
})
