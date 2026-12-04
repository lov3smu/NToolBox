import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { isPackaged: false, getPath: () => '' },
  nativeImage: { createFromPath: () => ({}) }
}))

import { jdbcDialect } from '../src/main/services/database/engines/dialect.js'
import {
  JdbcBridgeError,
  isBridgeConnectionLostError,
  validateJdbcDriverPaths
} from '../src/main/services/database/engines/jdbcBridge.js'
import { buildConnectionConfig } from '../src/shared/databaseConnection.js'
import {
  createDefaultConnection,
  generateConnectionName,
  normalizeConnectionRecord
} from '../src/renderer/src/views/database/connectionDefaults.js'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-jdbc-'))
const jarPath = path.join(dir, 'driver.jar')
fs.writeFileSync(jarPath, 'jar')

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('jdbcDialect', () => {
  it('quotes identifiers with the driver quote string and doubles it inside names', () => {
    expect(jdbcDialect('`').quote('user`name')).toBe('`user``name`')
    expect(jdbcDialect('"').quote('order')).toBe('"order"')
  })

  it('uses ANSI expression helpers', () => {
    const dialect = jdbcDialect('"')
    expect(dialect.castText('"col"')).toBe('CAST("col" AS VARCHAR)')
    expect(dialect.nullSafeEquals('"col"')).toBe('"col" = ?')
    expect(dialect.likeOperator).toBe('LIKE')
    expect(dialect.convertPlaceholders('SELECT ?')).toBe('SELECT ?')
  })
})

describe('validateJdbcDriverPaths', () => {
  it('requires at least one driver jar', () => {
    expect(() => validateJdbcDriverPaths([])).toThrowError('请添加至少一个 JDBC 驱动 JAR 文件')
  })

  it('rejects relative paths and non-jar files', () => {
    expect(() => validateJdbcDriverPaths(['lib/driver.jar'])).toThrowError(/驱动文件无效/)
    expect(() => validateJdbcDriverPaths([path.join(dir, 'driver.zip')])).toThrowError(/必须是 .jar/)
  })

  it('rejects missing files and keeps valid jars trimmed', () => {
    expect(() => validateJdbcDriverPaths([path.join(dir, 'missing.jar')])).toThrowError(/驱动文件不存在/)
    expect(validateJdbcDriverPaths([` ${jarPath} `])).toEqual([jarPath])
  })
})

describe('isBridgeConnectionLostError', () => {
  it('treats an exited bridge and SQLState 08 as connection loss', () => {
    expect(isBridgeConnectionLostError({ bridgeExited: true })).toBe(true)
    expect(isBridgeConnectionLostError(new JdbcBridgeError('lost', { sqlState: '08003' }))).toBe(true)
    expect(isBridgeConnectionLostError(new JdbcBridgeError('syntax', { sqlState: '42000' }))).toBe(false)
  })
})

describe('buildConnectionConfig for jdbc', () => {
  it('carries url, driver class and jar list, trimming and filtering values', () => {
    const config = buildConnectionConfig({
      engine: 'jdbc',
      host: 'ignored',
      jdbcUrl: '  jdbc:postgresql://localhost:5432/shop ',
      jdbcDriverClass: ' org.postgresql.Driver ',
      jdbcDriverPaths: [' /drivers/pg.jar ', '', null],
      enableConnectTimeout: true,
      connectTimeout: 15
    })
    expect(config).toMatchObject({
      engine: 'jdbc',
      jdbcUrl: 'jdbc:postgresql://localhost:5432/shop',
      jdbcDriverClass: 'org.postgresql.Driver',
      jdbcDriverPaths: ['/drivers/pg.jar'],
      connectTimeout: 15
    })
  })

  it('forces read-only mode for CLI connections', () => {
    const config = buildConnectionConfig({ engine: 'jdbc', jdbcUrl: 'jdbc:h2:mem:x' }, { forceReadOnly: true })
    expect(config.readOnly).toBe(true)
    expect(config.connectTimeout).toBeUndefined()
  })
})

describe('jdbc connection defaults', () => {
  it('creates and normalizes jdbc fields', () => {
    const defaults = createDefaultConnection()
    expect(defaults.jdbcUrl).toBe('')
    expect(defaults.jdbcDriverClass).toBe('')
    expect(defaults.jdbcDriverPaths).toEqual([])

    const record = normalizeConnectionRecord({
      engine: 'jdbc',
      jdbcUrl: 'jdbc:mysql://db:3306/shop',
      jdbcDriverPaths: ['/d/mysql.jar', '', null]
    })
    expect(record.jdbcUrl).toBe('jdbc:mysql://db:3306/shop')
    expect(record.jdbcDriverPaths).toEqual(['/d/mysql.jar'])
    expect(record.engine).toBe('jdbc')
  })

  it('derives connection names from the database, URL path, host or label', () => {
    expect(generateConnectionName({ engine: 'jdbc', database: 'shop', jdbcUrl: 'jdbc:h2:mem:x' })).toBe('shop')
    expect(
      generateConnectionName({ engine: 'jdbc', jdbcUrl: 'jdbc:postgresql://dbhost:5432/mydb?sslmode=disable' })
    ).toBe('mydb')
    expect(generateConnectionName({ engine: 'jdbc', jdbcUrl: 'jdbc:mysql://dbhost:3306/' })).toBe('dbhost')
    expect(generateConnectionName({ engine: 'jdbc', jdbcUrl: 'jdbc:h2:mem:test' })).toBe('JDBC')
    expect(
      generateConnectionName({ engine: 'jdbc', jdbcUrl: 'jdbc:postgresql://dbhost:5432/shop' }, ['shop', 'shop 2'])
    ).toBe('shop 3')
  })
})
