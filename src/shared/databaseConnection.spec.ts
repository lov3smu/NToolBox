import { describe, expect, it } from 'vitest'
import { buildConnectionConfig } from './databaseConnection'

describe('buildConnectionConfig normalization', () => {
  it('coerces ports, trims text fields and normalizes ssh/ssl flags', () => {
    const config = buildConnectionConfig({
      engine: 'mysql',
      host: ' db.local ',
      port: '3307',
      user: ' root ',
      password: 123,
      database: null,
      schema: 5,
      charset: ' utf8mb4 ',
      enableConnectTimeout: 'true',
      enableReadTimeout: true,
      readTimeout: 45,
      readOnly: 'yes',
      ssh: { enabled: 1, host: ' jump ', port: '2222', user: 'me', keyPath: ' /k ' },
      ssl: { enabled: true, verify: 'no', caPath: ' /ca.pem ' }
    })
    expect(config).toMatchObject({
      engine: 'mysql',
      host: 'db.local',
      port: 3307,
      user: 'root',
      password: '',
      database: '',
      schema: '',
      charset: 'utf8mb4',
      readTimeout: 45,
      ssh: { enabled: false, host: 'jump', port: 2222, user: 'me', keyPath: '/k' },
      ssl: { enabled: true, verify: true, caPath: '/ca.pem' }
    })
    expect(config.connectTimeout).toBeUndefined()
    expect(config.readOnly).toBeUndefined()
  })

  it('defaults invalid ssh port and treats non-boolean flags as false', () => {
    const config = buildConnectionConfig({
      engine: 'postgres',
      host: 123,
      port: 'abc',
      ssh: null,
      ssl: [],
      enableKeepAlive: 1
    })
    expect(config.host).toBeUndefined()
    expect(config.port).toBeUndefined()
    expect(config.ssh).toEqual({ enabled: false, host: '', port: 22, user: '', keyPath: '' })
    expect(config.ssl).toEqual({ enabled: false, verify: true, caPath: '' })
    expect(config.keepAliveInterval).toBeUndefined()
  })

  it('keeps forceReadOnly behavior for sqlite and jdbc', () => {
    expect(
      buildConnectionConfig({ engine: 'sqlite', filePath: '/tmp/a.db', readOnly: false }, { forceReadOnly: true })
    ).toMatchObject({
      engine: 'sqlite',
      readOnly: true
    })
    expect(
      buildConnectionConfig({ engine: 'jdbc', jdbcUrl: ' jdbc:h2:mem:x ' }, { forceReadOnly: true })
    ).toMatchObject({
      engine: 'jdbc',
      jdbcUrl: 'jdbc:h2:mem:x',
      readOnly: true
    })
  })
})
